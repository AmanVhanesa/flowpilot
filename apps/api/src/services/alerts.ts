import type { Types } from 'mongoose';
import { config } from '../config.js';
import { sendEmail } from '../email/send.js';
import { AuditRun, type AuditRunDoc } from '../models/AuditRun.js';
import { User } from '../models/User.js';
import type { WebsiteDoc } from '../models/Website.js';

/** Mails the owner when a site starts failing, not on every failure after that. */
export async function alertAuditFailed(run: AuditRunDoc, website: WebsiteDoc, reason: string) {
  const previous = await AuditRun.findOne(
    { website: website._id, _id: { $ne: run._id }, active: false },
    'status',
    { sort: { createdAt: -1 } },
  );
  if (previous?.status === 'failed') return;

  const user = await User.findById(run.user);
  if (!user) return;
  await sendEmail({
    to: user.email,
    subject: `Audit failed for ${website.name}`,
    text: `We could not audit ${website.url}.\n\nReason: ${reason}.\n\n${config.WEB_ORIGIN}/websites/${website.id}`,
  });
}

export async function alertPaymentFailed(userId: Types.ObjectId | string) {
  const user = await User.findById(userId);
  if (!user) return;
  await sendEmail({
    to: user.email,
    subject: 'Your FlowPilot payment failed',
    text: `The last payment for your subscription did not go through. Your plan stays active while the payment is retried.\n\n${config.WEB_ORIGIN}/billing`,
  });
}
