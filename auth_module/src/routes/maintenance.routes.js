// src/routes/maintenance.routes.js
import * as maintenanceService from '../services/maintenance.service.js';

export async function maintenanceRoutes(fastify) {
  fastify.post('/cleanup', async (req, reply) => {
    const { task, dry_run = true, max_volume_limit } = req.body || {};
    let result;

    if (task === 'sessions') {
      result = await maintenanceService.cleanupExpiredSessions({
        dryRun: dry_run,
        maxVolumeLimit: max_volume_limit,
        userId: req.user?.sub,
      });
    } else if (task === 'otps') {
      result = await maintenanceService.cleanupExpiredOtps({
        dryRun: dry_run,
        maxVolumeLimit: max_volume_limit,
        userId: req.user?.sub,
      });
    } else if (task === 'system_config') {
      result = await maintenanceService.cleanupSystemConfig({
        dryRun: dry_run,
        userId: req.user?.sub,
      });
    } else {
      return reply.status(400).send({ error: 'Invalid or unknown maintenance task' });
    }

    return reply.send(result);
  });

  fastify.post('/dry-run', async (req, reply) => {
    const { task, max_volume_limit } = req.body || {};
    return reply.send(
      await maintenanceService.cleanupExpiredSessions({
        dryRun: true,
        maxVolumeLimit: max_volume_limit,
        userId: req.user?.sub,
      })
    );
  });

  fastify.post('/user-reset', async (req, reply) => {
    const { target_user_id, dry_run = false } = req.body || {};
    if (!target_user_id) {
      return reply.status(400).send({ error: 'target_user_id is required' });
    }
    const result = await maintenanceService.performSingleUserReset({
      targetUserId: target_user_id,
      dryRun: dry_run,
      operatorUserId: req.user?.sub,
    });
    return reply.send(result);
  });
}
