import { Router } from 'express';
import { createEnquiry } from '../controllers/enquiryController.js';

const router = Router();

router.post('/enquiry/:slug', createEnquiry);

export default router;
