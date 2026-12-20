const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const connectDB = require('./config/db');
const { createApp } = require('./app');
const scheduler = require('./workers/scheduler');

const app = createApp();

(async () => {
  try {
    await connectDB();
    await Promise.all([
      require('./models/Score').syncIndexes(),
      require('./models/User').syncIndexes(),
      require('./models/Route').syncIndexes(),
      require('./models/NotificationLog').syncIndexes(),
    ]);
    scheduler.start();
    if (process.env.RUN_ON_BOOT === 'true') scheduler.runCycle();
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`Server running on port ${port}`));
  } catch (e) {
    console.error('Startup failed:', e.message);
    process.exit(1);
  }
})();
