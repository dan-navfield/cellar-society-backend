import express, { Request, Response } from 'express';
import { body, param, query, validationResult } from 'express-validator';
import { stripe, supabase } from '../app';

const router = express.Router();

// Validation middleware
const validateRequest = (req: Request, res: Response, next: any): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({
      error: 'Validation failed',
      details: errors.array()
    });
    return;
  }
  next();
};

// Error handler
const handleError = (error: any): string => {
  if (error.type === 'StripeCardError') {
    return error.message;
  } else if (error.type === 'StripeInvalidRequestError') {
    return 'Invalid request to Stripe';
  } else if (error.type === 'StripeAPIError') {
    return 'Stripe API error';
  } else if (error.type === 'StripeConnectionError') {
    return 'Network error communicating with Stripe';
  } else if (error.type === 'StripeAuthenticationError') {
    return 'Authentication error with Stripe';
  }
  return 'An unexpected error occurred';
};

// =============================================================================
// CUSTOMER MANAGEMENT
// =============================================================================

// Create customer
router.post('/customers',
  [
    body('email').isEmail().normalizeEmail(),
    body('name').optional().isString().trim(),
    body('metadata').optional().isObject()
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { email, name, metadata } = req.body;
      
      const customer = await stripe.customers.create({
        email,
        name,
        metadata: metadata || {}
      });
      
      res.json(customer);
    } catch (error: any) {
      console.error('Error creating customer:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// Get customer
router.get('/customers/:customerId',
  [param('customerId').isString().notEmpty()],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { customerId } = req.params;
      const customer = await stripe.customers.retrieve(customerId as string);
      res.json(customer);
    } catch (error: any) {
      console.error('Error retrieving customer:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// =============================================================================
// PAYMENT METHOD MANAGEMENT
// =============================================================================

// List payment methods
router.get('/customers/:customerId/payment-methods',
  [
    param('customerId').isString().notEmpty(),
    query('type').optional().isIn(['card', 'us_bank_account'])
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { customerId } = req.params;
      const { type = 'card' } = req.query;

      const paymentMethods = await stripe.paymentMethods.list({
        customer: customerId as string,
        type: type as any,
      });

      res.json(paymentMethods);
    } catch (error: any) {
      console.error('Error listing payment methods:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// Attach payment method
router.post('/customers/:customerId/payment-methods/:paymentMethodId/attach',
  [
    param('customerId').isString().notEmpty(),
    param('paymentMethodId').isString().notEmpty()
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { customerId, paymentMethodId } = req.params;

      const paymentMethod = await stripe.paymentMethods.attach(paymentMethodId as string, {
        customer: customerId as string,
      });

      res.json(paymentMethod);
    } catch (error: any) {
      console.error('Error attaching payment method:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// Detach payment method
router.post('/payment-methods/:paymentMethodId/detach',
  [param('paymentMethodId').isString().notEmpty()],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { paymentMethodId } = req.params;
      const paymentMethod = await stripe.paymentMethods.detach(paymentMethodId as string);
      res.json(paymentMethod);
    } catch (error: any) {
      console.error('Error detaching payment method:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// =============================================================================
// SUBSCRIPTION MANAGEMENT
// =============================================================================

// Create subscription
router.post('/subscriptions',
  [
    body('customerId').isString().notEmpty(),
    body('priceId').isString().notEmpty(),
    body('paymentMethodId').optional().isString()
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { customerId, priceId, paymentMethodId } = req.body;

      // Set default payment method if provided
      if (paymentMethodId) {
        await stripe.customers.update(customerId, {
          invoice_settings: {
            default_payment_method: paymentMethodId
          }
        });
      }

      const subscription = await stripe.subscriptions.create({
        customer: customerId,
        items: [{ price: priceId }],
        default_payment_method: paymentMethodId,
        expand: ['latest_invoice.payment_intent']
      });

      res.status(201).json(subscription);
    } catch (error: any) {
      console.error('Error creating subscription:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// Get subscription
router.get('/subscriptions/:subscriptionId',
  [param('subscriptionId').isString().notEmpty()],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { subscriptionId } = req.params;
      const subscription = await stripe.subscriptions.retrieve(subscriptionId as string, {
        expand: ['latest_invoice.payment_intent']
      });
      res.json(subscription);
    } catch (error: any) {
      console.error('Error retrieving subscription:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// List customer subscriptions
router.get('/customers/:customerId/subscriptions',
  [param('customerId').isString().notEmpty()],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { customerId } = req.params;
      const subscriptions = await stripe.subscriptions.list({
        customer: customerId as string,
        expand: ['data.latest_invoice.payment_intent']
      });
      res.json(subscriptions);
    } catch (error: any) {
      console.error('Error listing subscriptions:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// Cancel subscription
router.delete('/subscriptions/:subscriptionId',
  [param('subscriptionId').isString().notEmpty()],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { subscriptionId } = req.params;
      const subscription = await stripe.subscriptions.cancel(subscriptionId as string);
      res.json(subscription);
    } catch (error: any) {
      console.error('Error canceling subscription:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

// =============================================================================
// INVOICE MANAGEMENT
// =============================================================================

// List customer invoices
router.get('/customers/:customerId/invoices',
  [
    param('customerId').isString().notEmpty(),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { customerId } = req.params;
      const { limit = 10 } = req.query;

      const invoices = await stripe.invoices.list({
        customer: customerId as string,
        limit: Number(limit)
      });

      res.json(invoices);
    } catch (error: any) {
      console.error('Error listing invoices:', error);
      res.status(500).json({ error: handleError(error) });
    }
  }
);

export default router;
