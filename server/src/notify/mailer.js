const nodemailer = require('nodemailer');

let tx;
const transport = () => {
  if (!tx) {
    tx = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: 587,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return tx;
};

exports.sendBestTime = (to, routeName, time, score) => {
  if (!process.env.SMTP_PASS || process.env.SMTP_PASS === 'your_app_password') {
    console.warn('SMTP_PASS not set, skipping email');
    return Promise.resolve();
  }
  return transport().sendMail({
    from: process.env.SMTP_USER,
    to,
    subject: `Cleanest time for "${routeName}" is ${time}`,
    text: `Based on last week's data, pollution on "${routeName}" is lowest around ${time} (score ${score}). Travel then to breathe easier.`,
  });
};