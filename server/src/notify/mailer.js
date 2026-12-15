const nodemailer = require('nodemailer');
const NotificationLog = require('../models/NotificationLog');
const { ACTIVITY_PROFILES, scoreCategory } = require('../engine/scoring');

let tx;
const transport = () => {
  if (!tx) {
    const port = Number(process.env.SMTP_PORT || 587);
    tx = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return tx;
};

const isSmtpConfigured = () =>
  Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS &&
    process.env.SMTP_PASS !== 'your_app_password'
  );

const sendBestTime = async ({ user, route, time, score, isTest = false }) => {
  const activityLabel = (ACTIVITY_PROFILES[route?.activity] || ACTIVITY_PROFILES.commute).label;
  const cat = scoreCategory(score);
  const routeName = route?.name || 'Your route';
  const subjectPrefix = isTest ? '[Test Alert] ' : '';
  const subject = `${subjectPrefix}Cleanest ${activityLabel} window for "${routeName}" is ${time} (Score ${score})`;
  const text = [
    `Hi ${user.name || user.email},`,
    '',
    `Pollution on "${routeName}" (${activityLabel}) is lowest around ${time} with a score of ${score}/100 (${cat.label}).`,
    `Travel or exercise around ${time} to minimize particulate exposure.`,
    '',
    `— Anti-Pollution Routes`,
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#0f172a;">Clean Air Window Alert</h2>
      <p style="color:#475569;margin:0 0 16px;">Route: <strong>${routeName}</strong> (${activityLabel})</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:16px;margin-bottom:16px;">
        <div style="font-size:13px;color:#166534;text-transform:uppercase;letter-spacing:0.05em;">Cleanest 15-min Slot</div>
        <div style="font-size:28px;font-weight:700;color:#15803d;margin:4px 0;">${time}</div>
        <div style="font-size:14px;color:#166534;">Pollution Score: <strong>${score}/100</strong> (${cat.label})</div>
      </div>
      <p style="color:#334155;font-size:14px;line-height:1.5;">${cat.label} air quality expected. Head out around <strong>${time}</strong> to breathe easier.</p>
    </div>
  `;

  let status = 'sent';
  let message = `Email sent to ${user.email}`;

  if (!isSmtpConfigured()) {
    status = 'skipped_no_smtp';
    message = `SMTP credentials not configured in server/.env (alert logged for ${user.email})`;
    console.warn(message);
  } else {
    try {
      await transport().sendMail({
        from: process.env.SMTP_USER,
        to: user.email,
        subject,
        text,
        html,
      });
    } catch (err) {
      status = 'failed';
      message = err.message;
      console.error('Mail send failed:', err.message);
    }
  }

  const log = await NotificationLog.create({
    user: user._id,
    route: route?._id,
    routeName,
    activity: route?.activity || 'commute',
    bestTime: time,
    score,
    status,
    message,
  });

  return log;
};

module.exports = {
  isSmtpConfigured,
  sendBestTime,
};
