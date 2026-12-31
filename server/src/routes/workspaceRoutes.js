import { Router } from 'express';
import { listWorkspaces, deleteWorkspace } from '../controllers/workspaceController.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, listWorkspaces);
router.delete('/:id', requireAuth, requireRoles(['owner', 'admin']), deleteWorkspace);

export default router;

