require("dotenv").config();
const express = require("express");
const cors = require("cors");
const corsOptions = require("./config/cors");
const corsError = require("./middleware/corsError");

const app = express();
app.set("trust proxy", true);
app.use(cors(corsOptions));
app.use(express.json());

// Preserve the existing optional TTS integration.
try {
  app.use("/api/tts", require("./routes/tts"));
} catch (error) {
  // TTS remains optional, as in the original application.
}

// Routers retain complete original paths to avoid changing frontend calls.
app.use(require("./routes/health"));
app.use(require("./routes/stats"));
app.use(require("./routes/music"));
app.use(require("./routes/people"));
app.use(require("./routes/auth"));
app.use(require("./routes/albums"));
app.use(require("./routes/exports"));
app.use(require("./routes/events"));
app.use(require("./routes/rsvp"));
app.use(require("./routes/announcements"));
app.use(require("./routes/sales"));

app.use(corsError);

const PORT = process.env.PORT || 5000;
function startServer() {
  // Open the HTTP port independently of PostgreSQL. Schema initialization
  // happens on the first database operation, not on Render boot.
  return app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Server running at http://localhost:${PORT}`);
  });
}
if (require.main === module) startServer();
module.exports = { app, startServer };
