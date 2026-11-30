const nodemailer = require('nodemailer');
const tx = nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: 587,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

exports.sendBestTime = (to, routeName, time, score) =>
  tx.sendMail({
    from: process.env.SMTP_USER, to,
    subject: `Cleanest time for "${routeName}" is ${time}`,
    text: `Based on the last week's data, the lowest pollution on "${routeName}" is around ${time} (score ${score}). Travel soon to breathe easier.`,
  });