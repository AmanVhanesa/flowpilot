import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';

interface Email {
  to: string;
  subject: string;
  text: string;
}

const smtp = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL) : null;

/** With SMTP_URL (Mailtrap, Ethereal…) this really sends. Without it, the mail goes to the log. */
export async function sendEmail(email: Email): Promise<void> {
  if (!smtp) {
    logger.info(`\n--- email to ${email.to} ---\n${email.subject}\n\n${email.text}\n---`);
    return;
  }
  try {
    await smtp.sendMail({ from: config.MAIL_FROM, ...email });
  } catch (err) {
    // A mail outage must not fail the audit or webhook that triggered it.
    logger.error({ err, subject: email.subject }, 'could not send email');
  }
}
