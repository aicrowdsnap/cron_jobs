export default async function handler(req, res) {
  // Accept both GET (from Vercel cron) and POST (from manual triggers like Postman)
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  const authHeader = req.headers.authorization;
  const vercelCronHeader = req.headers['x-vercel-cron'];
  
  // Allow if: manual trigger with valid Bearer token OR from Vercel Cron
  const isValidManualTrigger = authHeader === `Bearer ${process.env.CLOUDINARY_BACKUP_SECRET}`;
  const isFromVercelCron = vercelCronHeader === '1';
  
  if (!isValidManualTrigger && !isFromVercelCron) {
    console.warn('[CLOUDINARY-BACKUP] Blocked unauthorized backup attempt.');
    console.warn('[CLOUDINARY-BACKUP] Method:', req.method);
    console.warn('[CLOUDINARY-BACKUP] Auth header:', authHeader ? 'present' : 'missing');
    console.warn('[CLOUDINARY-BACKUP] Vercel cron header:', vercelCronHeader);
    return res.status(401).json({
      success: false,
      error: "Unauthorized: Invalid secret token",
    });
  }

  try {
    const url = process.env.CLOUDINARY_BACKUP_URL;

    if (!url) {
      return res.status(500).json({
        success: false,
        message: "CLOUDINARY_BACKUP_URL is not configured",
      });
    }

    console.log("[CLOUDINARY-BACKUP] Cron started:", new Date().toISOString());

    // Fire-and-forget: Start the backup but don't wait for completion
    // This prevents timeout issues when the backup takes longer than 120 seconds
    fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.CLOUDINARY_BACKUP_SECRET}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
    }).then(async (response) => {
      const data = await response.json();
      console.log("[CLOUDINARY-BACKUP] Status:", response.status);
      console.log("[CLOUDINARY-BACKUP] Response:", data);
      
      if (response.ok) {
        console.log("[CLOUDINARY-BACKUP] ✅ Backup completed successfully");
      } else {
        console.error("[CLOUDINARY-BACKUP] ❌ Backup failed:", data);
      }
    }).catch((error) => {
      console.error("[CLOUDINARY-BACKUP] ❌ Error during backup:", error.message);
    });

    // Return immediately
    return res.status(200).json({
      success: true,
      job: "cloudinary-backup",
      message: "Cloudinary backup cron triggered successfully",
      triggeredAt: new Date().toISOString(),
      note: "Backup is running in background. Check logs for completion status.",
    });
  } catch (error) {
    console.error("[CLOUDINARY-BACKUP] Error:", error);

    return res.status(500).json({
      success: false,
      job: "cloudinary-backup",
      error: error.message,
    });
  }
}
