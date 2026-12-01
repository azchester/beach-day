# Pilot dependencies on AWS

This stack supports the existing Render web service. It creates two EC2 instances with stable public IPv4 addresses, three retained encrypted data volumes and two encrypted root disks. AWS Systems Manager Session Manager provides administration. The mail host receives signed Resend events over HTTPS. The removal authority and mail relay each listen on loopback and accept private traffic through a dedicated SSH forward. The hosts use one Virginia Availability Zone. The removal ledger and witness live on separate volumes with independent recovery procedures.

At 730 hours per month in `us-east-1`, budget about **$24/month** for two Standard-credit `t3.micro` instances, two IPv4 addresses and 19 GB of gp3 storage. This is about **$31.25/month** including the existing Render service and disk. Data transfer, snapshots, separate backup storage and paid Resend usage can add costs. [EC2](https://aws.amazon.com/ec2/instance-types/t3/) · [IPv4](https://aws.amazon.com/vpc/pricing/) · [EBS](https://aws.amazon.com/ebs/volume-types/) · [Resend](https://resend.com/pricing)

## Review the change set

Use an authorized session in the Snapdly AWS account. Create a reviewable CloudFormation change set before provisioning.

```sh
aws cloudformation deploy --region us-east-1 --stack-name snapdly-pilot-dependencies \
  --template-file infra/aws/pilot-dependencies/stack.yaml \
  --capabilities CAPABILITY_IAM --no-execute-changeset
```

After approval and execution, use the stack outputs for the EC2 instance IDs, data volume IDs, forwarding security group and IP addresses. In Render's **Connect → Outbound** panel, identify every applicable IPv4 CIDR. Add those exact CIDRs as TCP 22 sources in the forwarding security group. The security group permits SSH from those ranges and OpenSSH verifies the forwarding account's own key. Verify the current Render list before changing the rules. [Render outbound addresses](https://render.com/docs/outbound-ip-addresses)

## Bring up the private services

1. Use Session Manager to install the verified Node LTS release, locked production dependencies and reviewed application revision on both hosts. Use a verified release archive or authenticated Git checkout. Keep the service source read-only to its users.
2. Match each disk to its stack output volume ID before formatting a new blank volume. Mount by filesystem UUID. Use `/srv/snapdly-mail` on the mail host. Put the relay database and the provider receipt database in separate mode-0700 directories owned by their corresponding service users. Mount the removal ledger at `/var/lib/snapdly-removals` and its witness at `/srv/snapdly-witness` on their separate disks. Keep the witness outside ledger restores.
3. Use the existing removal service and initialization procedure. Configure its read and write tokens separately. Prepare one forwarding key per host and restrict each SSH account to its respective loopback destination. Confirm each host-key fingerprint using a Session Manager session before pinning it in Render. [Pilot host services](../../pilot-host/README.md)
4. Use the [Resend setup](../../pilot-host/resend.md) to verify the sender, initialize the provider receipt database, and install the adapter and relay. Test signed webhook delivery and receipt recovery using a reserved test identity.
5. Populate the approved Render service's environment with the values from the [Render deployment guide](../../render/README.md). Generate a dedicated 32-byte account mail key and store it through your secret manager. The Resend API key, webhook signing secret and deletion write token belong on the relevant private hosts. Redeploy only after both private services pass their checks.

The stack covers dependency hosting for the approved Render pilot. Provision the restricted staff maintenance path and off-host app database backups before inviting families. [Recovery and staff release checks](../../render/README.md#before-inviting-families)
