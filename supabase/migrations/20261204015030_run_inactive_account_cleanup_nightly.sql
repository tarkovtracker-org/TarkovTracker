-- Keep the existing job and batch size while clearing eligible accounts sooner.
SELECT cron.alter_job(jobid, schedule := '45 3 * * *')
FROM cron.job
WHERE jobname = 'inactive-account-cleanup';
