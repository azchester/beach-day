"use strict";

const { join } = require("node:path");
const { openSync } = require("fontkit");
const PDFDocument = require("pdfkit");
const ReportTemplate = require("../report-template");

const fonts = join(__dirname, "report-fonts");
const faces = {
  text: join(fonts, "Nunito-text.ttf"),
  heading: join(fonts, "Nunito-heading.ttf"),
  fallback: join(fonts, "DejaVuSans.ttf")
};
const coverage = new Map();
function supports(face, text) {
  if (!coverage.has(face)) coverage.set(face, openSync(faces[face]));
  return [...text].every(letter => /\s/u.test(letter) || coverage.get(face).hasGlyphForCodePoint(letter.codePointAt(0)));
}

function sendReportPdf(res, report) {
  const model = ReportTemplate.saved(report);
  const ink = "#163f43";
  const teal = "#176363";
  const rows = [];
  function line(text, style = "body") {
    if (!text) return;
    const heading = ["brand", "title", "heading", "label"].includes(style);
    let face = heading ? "heading" : "text";
    if (!supports(face, text)) face = "fallback";
    rows.push({ text, style, face });
  }
  line("snapdly · Beach Day", "brand");
  line(model.title, "title");
  line(model.period, "period");
  line(model.generated, "meta");
  line(model.summary);
  for (const section of model.sections) {
    line(section.title, "heading");
    if (section.skill) { line("Practiced", "label"); line(section.skill); }
    for (const note of section.notes || []) line(note);
    for (const observation of section.observations) {
      line(observation.title, "observation");
      line(observation.detail);
      if (observation.progression) { line("Challenge change", "label"); line(observation.progression); }
    }
    line(section.trend, "meta");
    if (section.nextStep) { line("Try together", "label"); line(section.nextStep); }
  }
  if (model.nextStep) { line("Try together", "label"); line(model.nextStep); }

  // The system print dialog can use the device's wider font library for other scripts.
  if (rows.some(row => row.face === "fallback" && !supports("fallback", row.text))) return false;
  const generated = new Date(report.generatedAt);
  const pdf = new PDFDocument({
    size: "LETTER", margins: { top: 50, bottom: 48, left: 52, right: 52 }, lang: "en-US", tagged: true, displayTitle: true,
    info: { Title: model.title, Author: "snapdly", CreationDate: generated, ModDate: generated }
  });
  const filename = "snapdly-" + (report.kind === "weekly" ? "weekly" : "activity") + "-" + report.to + ".pdf";
  const structure = pdf.struct("Document");
  pdf.addStructure(structure);
  Object.entries(faces).forEach(([key, path]) => pdf.registerFont(key, path));
  const styles = {
    brand: [12, teal, 0, 8], title: [25, ink, 0, 9], period: [13, ink, 0, 3],
    meta: [10, "#425b60", 1, 8], heading: [17, ink, 13, 4], label: [10, teal, 5, 2],
    observation: [11, ink, 6, 2], body: [11, "#23363a", 0, 5]
  };
  for (const { text, style, face } of rows) {
    const [size, color, before, after] = styles[style];
    pdf.font(face).fontSize(size);
    const height = pdf.heightOfString(text);
    const keep = ["heading", "label", "observation"].includes(style) ? 25 : 0;
    if (pdf.y + before + Math.min(height, 100) + keep > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
    pdf.y += before;
    if (style === "heading") {
      pdf.markContent("Artifact");
      pdf.moveTo(52, pdf.y - 5).lineTo(pdf.page.width - 52, pdf.y - 5).strokeColor("#abc9c4").lineWidth(0.8).stroke();
      pdf.endMarkedContent();
    }
    const type = style === "title" ? "H1" : style === "heading" ? "H2" : "P";
    pdf.fillColor(color).text(text, { lineGap: 1.5, structType: type, structParent: structure });
    pdf.endMarkedContent();
    pdf.y += after;
  }
  structure.end();
  pdf.end();
  res.writeHead(200, {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + filename + '"',
    "Cache-Control": "private, no-store"
  });
  pdf.on("error", error => res.destroy(error));
  pdf.pipe(res);
  return true;
}

module.exports = { sendReportPdf };
