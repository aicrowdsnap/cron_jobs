import { NextResponse } from 'next/server';
import { runDatabaseBackup } from '@/scripts/db-backup';

export const runtime = 'nodejs';
export const maxDuration = 300; // 5 minutes

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const vercelCronHeader = request.headers.get('x-vercel-cron');
  
  const expectedSecret = process.env.CRON_SECRET;

  if (!expectedSecret) {
    console.error('[API] CRON_SECRET is not configured.');
    return NextResponse.json({ 
      success: false, 
      error: 'Server configuration error.' 
    }, { status: 500 });
  }

  // Allow if: manual trigger with valid Bearer token OR from Vercel Cron
  const isValidManualTrigger = authHeader === `Bearer ${expectedSecret}`;
  const isFromVercelCron = vercelCronHeader === '1';

  if (!isValidManualTrigger && !isFromVercelCron) {
    console.warn('[API] Blocked unauthorized backup attempt.');
    return NextResponse.json({ 
      success: false, 
      error: 'Unauthorized' 
    }, { status: 401 });
  }

  try {
    console.log('[API] Triggering database backup...');
    const result = await runDatabaseBackup();
    
    // Call HR app backup endpoint
    console.log('[API] Calling HR app backup endpoint...');
    const hrSecret = process.env.CRON_SECRET;
    const hrAppUrl = process.env.HR_APP_URL;
    
    const hrResponse = await fetch(`${hrAppUrl}/api/backup`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${hrSecret}`
      }
    });
    
    const hrResult = await hrResponse.json();
    
    if (!hrResponse.ok) {
      console.error('[API] HR app backup failed:', hrResult);
    } else {
      console.log('[API] HR app backup completed successfully');
    }
    
    return NextResponse.json({ 
      success: true, 
      message: 'Database backup completed and uploaded successfully.',
      data: {
        dbBackup: result,
        hrBackup: hrResult
      }
    }, { status: 200 });
    
  } catch (error: any) {
    console.error('[API] Backup critical failure:', error);
    
    return NextResponse.json({
      success: false,
      error: 'Backup failed to complete', 
      details: error?.message || 'Unknown execution error'
    }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const vercelCronHeader = request.headers.get('x-vercel-cron');
  
  const expectedSecret = process.env.CLOUDINARY_BACKUP_SECRET;

  if (!expectedSecret) {
    console.error('[CLOUDINARY-BACKUP] CLOUDINARY_BACKUP_SECRET is not configured.');
    return NextResponse.json({ 
      success: false, 
      error: 'Server configuration error.' 
    }, { status: 500 });
  }

  // Allow if: manual trigger with valid Bearer token OR from Vercel Cron
  const isValidManualTrigger = authHeader === `Bearer ${expectedSecret}`;
  const isFromVercelCron = vercelCronHeader === '1';
  
  if (!isValidManualTrigger && !isFromVercelCron) {
    console.warn('[CLOUDINARY-BACKUP] Blocked unauthorized backup attempt.');
    console.warn('[CLOUDINARY-BACKUP] Auth header:', authHeader ? 'present' : 'missing');
    console.warn('[CLOUDINARY-BACKUP] Vercel cron header:', vercelCronHeader);
    return NextResponse.json({ 
      success: false, 
      error: 'Unauthorized: Invalid secret token' 
    }, { status: 401 });
  }

  try {
    console.log('[CLOUDINARY-BACKUP] Cron started:', new Date().toISOString());

    const cloudinaryBackupUrl = process.env.CLOUDINARY_BACKUP_URL;

    if (!cloudinaryBackupUrl) {
      return NextResponse.json({
        success: false,
        error: 'CLOUDINARY_BACKUP_URL is not configured',
      }, { status: 500 });
    }

    // Fire-and-forget: Start the backup but don't wait for completion
    // This prevents timeout issues when the backup takes longer than 120 seconds
    fetch(cloudinaryBackupUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${expectedSecret}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(290000), // 290 seconds (just under our 300s limit)
    }).then(async (response) => {
      const data = await response.json();
      console.log('[CLOUDINARY-BACKUP] Status:', response.status);
      console.log('[CLOUDINARY-BACKUP] Response:', data);
      
      if (response.ok) {
        console.log('[CLOUDINARY-BACKUP] ✅ Backup completed successfully');
      } else {
        console.error('[CLOUDINARY-BACKUP] ❌ Backup failed:', data);
      }
    }).catch((error) => {
      console.error('[CLOUDINARY-BACKUP] ❌ Error during backup:', error.message);
    });

    // Return immediately
    return NextResponse.json({
      success: true,
      job: 'cloudinary-backup',
      message: 'Cloudinary backup cron triggered successfully',
      triggeredAt: new Date().toISOString(),
      note: 'Backup is running in background. Check logs for completion status.',
    }, { status: 200 });

  } catch (error: any) {
    console.error('[CLOUDINARY-BACKUP] Error:', error);

    return NextResponse.json({
      success: false,
      job: 'cloudinary-backup',
      error: error.message || 'Unknown execution error'
    }, { status: 500 });
  }
}