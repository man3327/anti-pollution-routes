const axios = require('axios');
const NotificationLog = require('../models/NotificationLog');
const { ACTIVITY_PROFILES, scoreCategory } = require('../engine/scoring');

const getEmailProvider = () => {
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.BREVO_API_KEY) return 'brevo';
  return null;
};

const isEmailConfigured = () => Boolean(getEmailProvider());

const sendViaHttpsApi = async ({ to, subject, text, html }) => {
  const provider = getEmailProvider();
  const from = process.env.EMAIL_FROM || (provider === 'resend' ? 'AeroRoute <onboarding@resend.dev>' : 'no-reply@aeroroute.app');

  if (provider === 'resend') {
    await axios.post(
      'https://api.resend.com/emails',
      { from, to: [to], subject, text, html },
      {
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );
    return 'resend';
  }

  if (provider === 'brevo') {
    await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: { name: 'AeroRoute', email: from.replace(/.*<|>.*$/g, '').trim() },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      },
      {
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );
    return 'brevo';
  }

  throw new Error('No email API key configured');
};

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
    `— AeroRoute`,
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:2px solid #18181b;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#18181b;">Clean Air Window Alert</h2>
      <p style="color:#52525b;margin:0 0 16px;">Route: <strong>${routeName}</strong> (${activityLabel})</p>
      <div style="background:#fff0f7;border:2px solid #18181b;border-radius:10px;padding:16px;margin-bottom:16px;">
        <div style="font-size:12px;color:#be185d;text-transform:uppercase;letter-spacing:0.05em;font-weight:700;">Cleanest 15-min Slot</div>
        <div style="font-size:28px;font-weight:800;color:#ff2e8b;margin:4px 0;">${time}</div>
        <div style="font-size:14px;color:#18181b;">Pollution Score: <strong>${score}/100</strong> (${cat.label})</div>
      </div>
      <p style="color:#3f3f46;font-size:14px;line-height:1.5;">${cat.label} air quality expected. Head out around <strong>${time}</strong> to breathe easier.</p>
    </div>
  `;

  let status = 'sent';
  let message = `Email sent to ${user.email}`;

  if (!isEmailConfigured()) {
    status = 'skipped_no_api_key';
    message = `Set RESEND_API_KEY or BREVO_API_KEY to deliver emails (logged for ${user.email})`;
  } else {
    try {
      const provider = await sendViaHttpsApi({ to: user.email, subject, text, html });
      message = `Email sent to ${user.email} via ${provider}`;
    } catch (err) {
      status = 'failed';
      message = err.response?.data?.message || err.message;
      console.error('Email API send failed:', message);
    }
  }

  return NotificationLog.create({
    user: user._id,
    route: route?._id,
    routeName,
    activity: route?.activity || 'commute',
    bestTime: time,
    score,
    status,
    message,
  });
};

module.exports = {
  getEmailProvider,
  isEmailConfigured,
  sendBestTime,
};
