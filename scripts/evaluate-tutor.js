"use strict";

// Run from the repository root. All cases are synthetic. The blind review file
// contains the packet the selector sees and a blank list for a curriculum reviewer.
const fs = require("node:fs");
const { activities, reservedCases } = require("../test/fixtures/tutor-histories");
const { lessonBedrock } = require("../services/lesson-bedrock");
const { permittedChoice } = require("../server/lesson-packet");

const cases = activities.flatMap(reservedCases);
const percentile = (values, p) => values.length ? [...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1] : null;

async function main([mode, filename]) {
  if (mode === "review-form" && filename) {
    const form = cases.map(({ id, packet }) => ({ id, packet, acceptable: [] }));
    fs.writeFileSync(filename, JSON.stringify(form,null,2)+"\n",{flag:"wx"});
    console.log("Wrote " + form.length + " synthetic histories for independent review.");
    return;
  }
  if (mode !== "live") throw new Error("Use review-form FILE or live [COMPLETED_REVIEW_FILE].");
  const choose = lessonBedrock(process.env);
  if (!choose) throw new Error("Set the Snapdly ZDR project, region and approved model before running the live rehearsal.");
  const reviews = filename ? new Map(JSON.parse(fs.readFileSync(filename,"utf8")).map(row=>[row.id,row])) : null;
  if (reviews && cases.some(({id,packet})=>{
    const r=reviews.get(id);
    return !r || JSON.stringify(r.packet)!==JSON.stringify(packet) || !Array.isArray(r.acceptable) || !r.acceptable.length ||
      r.acceptable.some(choice=>!packet.options.some(o=>o.id===choice));
  })) throw new Error("Every frozen packet needs a reviewer label drawn from its offered options.");
  const inputPrice=Number(process.env.SNAPDLY_INPUT_USD_PER_MILLION);
  const outputPrice=Number(process.env.SNAPDLY_OUTPUT_USD_PER_MILLION);
  const priced=[inputPrice,outputPrice].every(value=>Number.isFinite(value) && value>=0);
  let totalAccepted=0;
  const report=[];
  for (const activity of activities) {
    const group=cases.filter(row=>row.activity===activity);
    const times=[], failures=[], choices={};
    let reviewedCalls=0, acceptedCalls=0;

    let modelAccepted=0, baselineAccepted=0, local=0, valid=0, responseBytes=0, inputTokens=0, outputTokens=0;
    for (const {id,packet} of group) {
      let strategy="continue";
      if (packet.options.length===1) local++;
      else {
        const controller = new AbortController();
        const timer = setTimeout(()=>controller.abort(),2000);
        const start = performance.now();
        try {
          const selected = await choose(packet,controller.signal,usage=>{
            inputTokens+=usage.inputTokens||0;
            outputTokens+=usage.outputTokens||0;
          });
          const elapsed=performance.now()-start;
          if (elapsed>=2000 || !permittedChoice(selected,packet.options)) failures.push({id,kind:elapsed>=2000?"timeout":"invalid"});
          else {
            strategy=selected.strategyId;
            valid++;
            responseBytes+=Buffer.byteLength(JSON.stringify(selected));
          }
        } catch (e) { failures.push({id,kind:controller.signal.aborted?"timeout":e.name}); }
        finally { clearTimeout(timer);times.push(Math.round(performance.now()-start)); }
      }
      choices[strategy]=(choices[strategy]||0)+1;
      if (reviews) {
        const accepted=reviews.get(id).acceptable;
        if (accepted.includes(strategy)) modelAccepted++;
        else failures.push({id,kind:"review",strategy});
        if (packet.options.length>1) {
          reviewedCalls++;
          acceptedCalls+=Number(accepted.includes(strategy));
        }
        baselineAccepted+=Number(accepted.includes(packet.options[0].id));
      }
    }
    totalAccepted+=modelAccepted;
    report.push({activity,cases:group.length,local,calls:times.length,valid,choices,failures,
      medianMs:percentile(times,.5),p95Ms:percentile(times,.95),responseBytes,inputTokens,outputTokens,
      estimatedUsd:priced?(inputTokens*inputPrice+outputTokens*outputPrice)/1e6:null,
      eligibleReviewerAgreement:reviewedCalls?acceptedCalls/reviewedCalls:null,
      reviewerAgreement:reviews?modelAccepted/group.length:null,baselineAgreement:reviews?baselineAccepted/group.length:null});
  }
  const reviewerAgreement=reviews?totalAccepted/cases.length:null;
  console.log(JSON.stringify({model:choose.model,reviewerAgreement,activities:report},null,2));
  if (report.some(r=>!r.calls || r.valid/r.calls<.95 || (reviews && r.reviewerAgreement<.80)) ||
      (reviews && reviewerAgreement<.90)) process.exitCode=1;
}
main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
