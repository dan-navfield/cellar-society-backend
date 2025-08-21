import express, { Request, Response } from 'express';
import Stripe from 'stripe';
import { body, param, query, validationResult } from 'express-validator';
import { createClient } from '@supabase/supabase-js';
import { 
  validateStripeCustomer, 
  validateStripePaymentMethod,
  validateStripeSubscription,
  handleStripeError 
} from '../utils/stripe';

// Initialize Stripe with debug logging
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
console.log('🔑 Stripe secret key loaded:', stripeSecretKey ? `${stripeSecretKey.substring(0, 12)}...` : 'NOT FOUND');
console.log('🔍 Key length:', stripeSecretKey?.length);
console.log('🔍 Key starts with sk_test:', stripeSecretKey?.startsWith('sk_test_'));
console.log('🔍 Key trimmed:', stripeSecretKey?.trim().length);

if (!stripeSecretKey) {
  throw new Error('STRIPE_SECRET_KEY environment variable is not set');
}

// Clean the key of any potential whitespace or hidden characters
const cleanKey = stripeSecretKey.trim();

const stripe = new Stripe(cleanKey, {
  apiVersion: '2023-10-16',
});

// Initialize Supabase with proper error handling
let supabase: any = null;
try {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  
  if (supabaseUrl && supabaseServiceKey) {
    supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
    console.log('✅ Supabase client initialized successfully');
  } else {
    console.warn('⚠️ Supabase configuration missing - running without user sync');
  }
} catch (error) {
  console.error('❌ Failed to initialize Supabase client:', error);
  console.log('🔄 Continuing without Supabase integration');
}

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

// Create customer
router.post('/customers',
  [
    body('userId').isString().notEmpty().withMessage('User ID is required'),
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('name').optional().isString().trim(),
    body('phone').optional().isString(),
    body('metadata').optional().isObject()
  ],
  validateRequest, async (req: Request, res: Response) => {
  try {
    const { userId, email, name, phone, metadata } = req.body;

    // Check if customer already exists in Supabase
    let existingProfile = null;
    if (supabase) {
      const { data } = await supabase
        .from('profiles')
        .select('stripe_customer_id')
        .eq('id', userId)
        .single();
      existingProfile = data;
    }

    if (existingProfile?.stripe_customer_id) {
      // Return existing customer
      const customer = await stripe.customers.retrieve(existingProfile.stripe_customer_id);
      return res.json(customer);
    }

    // Create new Stripe customer
    const customer = await stripe.customers.create({
      email,
      name,
      phone,
      metadata: {
        userId,
        ...metadata,
      },
    });

    // Update user profile with Stripe customer ID
    if (supabase) {
      await supabase
        .from('profiles')
        .update({ stripe_customer_id: customer.id })
        .eq('id', userId);
    }

    return res.status(201).json(customer);
  } catch (error: any) {
    console.error('❌ DETAILED ERROR creating customer:');
    console.error('Error type:', error.type);
    console.error('Error message:', error.message);
    console.error('Error code:', error.code);
    console.error('Error statusCode:', error.statusCode);
    console.error('Full error object:', JSON.stringify(error, null, 2));
    return res.status(500).json({ error: handleStripeError(error) });
  }
});

// Get customer
router.get('/customers/:customerId',
  [
    param('customerId').isString().notEmpty()
  ],
  validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const customer = await stripe.customers.retrieve(customerId as string);
    
    if (customer.deleted) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }
    
    res.json(customer);
  } catch (error: any) {
    console.error('Error retrieving customer:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// Update customer
router.put('/customers/:customerId', [
  param('customerId').isString().notEmpty(),
  body('email').optional().isEmail().normalizeEmail(),
  body('name').optional().isString().trim(),
  body('phone').optional().isString(),
  body('metadata').optional().isObject()
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const updateData = req.body;

    const customer = await stripe.customers.update(customerId as string, updateData);
    return res.status(201).json(customer);
  } catch (error: any) {
    console.error('❌ DETAILED ERROR creating customer:');
    console.error('Error type:', error.type);
    console.error('Error message:', error.message);
    console.error('Error code:', error.code);
    console.error('Error statusCode:', error.statusCode);
    console.error('Full error object:', JSON.stringify(error, null, 2));
    return res.status(500).json(handleStripeError(error));
  }
});

// Get customer payment methods
router.get('/customers/:customerId/payment-methods', [
  param('customerId').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    
    const paymentMethods = await stripe.paymentMethods.list({
      customer: customerId as string,
      type: 'card',
    });

    return res.json(paymentMethods);
  } catch (error: any) {
    console.error('Error retrieving payment methods:', error);
    return res.status(500).json({ error: handleStripeError(error) });
  }
});

// Attach payment method to customer
router.post('/customers/:customerId/payment-methods', [
  param('customerId').isString().notEmpty(),
  body('payment_method').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const { payment_method } = req.body;

    const attachedPaymentMethod = await stripe.paymentMethods.attach(payment_method, {
      customer: customerId as string,
    });

    return res.json(attachedPaymentMethod);
  } catch (error: any) {
    console.error('Error attaching payment method:', error);
    return res.status(500).json({ error: handleStripeError(error) });
  }
});

// Detach payment method from customer
router.delete('/customers/:customerId/payment-methods/:paymentMethodId', [
  param('customerId').isString().notEmpty(),
  param('paymentMethodId').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { paymentMethodId } = req.params;

    const detachedPaymentMethod = await stripe.paymentMethods.detach(paymentMethodId as string);

    return res.json(detachedPaymentMethod);
  } catch (error: any) {
    console.error('Error detaching payment method:', error);
    return res.status(500).json({ error: handleStripeError(error) });
  }
});

// Set default payment method
router.put('/customers/:customerId/default-payment-method', [
  param('customerId').isString().notEmpty(),
  body('payment_method').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const { payment_method } = req.body;

    const customer = await stripe.customers.update(customerId as string, {
      invoice_settings: {
        default_payment_method: payment_method
      }
    });

    res.json(customer);
  } catch (error) {
    console.error('Error setting default payment method:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// Get subscription
router.get('/subscriptions/:subscriptionId', [
  param('subscriptionId').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { subscriptionId } = req.params;
    
    const subscription = await stripe.subscriptions.retrieve(subscriptionId as string, {
      expand: ['latest_invoice.payment_intent', 'customer'],
    });

    res.json(subscription);
  } catch (error) {
    console.error('Error retrieving subscription:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// Update subscription
router.put('/subscriptions/:subscriptionId', [
  param('subscriptionId').isString().notEmpty(),
  body('items').optional().isArray(),
  body('default_payment_method').optional().isString(),
  body('cancel_at_period_end').optional().isBoolean(),
  body('proration_behavior').optional().isIn(['create_prorations', 'none', 'always_invoice']),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { subscriptionId } = req.params;
    const updateData = req.body;

    const subscription = await stripe.subscriptions.update(subscriptionId as string, {
      ...updateData,
      expand: ['latest_invoice.payment_intent'],
    });

    res.json(subscription);
  } catch (error) {
    console.error('Error updating subscription:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// Cancel subscription
router.delete('/subscriptions/:subscriptionId', [
  param('subscriptionId').isString().notEmpty(),
  body('immediately').optional().isBoolean(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { subscriptionId } = req.params;
    const { immediately = false } = req.body;

    let subscription;
    
    if (immediately) {
      subscription = await stripe.subscriptions.cancel(subscriptionId as string);
      
      // Clear subscription ID from user profile
      if (supabase) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('stripe_subscription_id', subscriptionId)
          .single();
        
        if (profile) {
          await supabase
            .from('profiles')
            .update({ 
              stripe_subscription_id: null,
              subscription_status: 'canceled',
              user_type: 'free'
            })
            .eq('id', profile.id);
        }
      }
    } else {
      subscription = await stripe.subscriptions.update(subscriptionId as string, {
        cancel_at_period_end: true
      });
    }

    res.json(subscription);
  } catch (error) {
    console.error('Error canceling subscription:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// =============================================================================
// INVOICE MANAGEMENT
// =============================================================================

// Get customer invoices
router.get('/customers/:customerId/invoices', [
  param('customerId').isString().notEmpty(),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('status').optional().isIn(['draft', 'open', 'paid', 'uncollectible', 'void']),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    const { limit = 10, status } = req.query;

    const invoices = await stripe.invoices.list({
      customer: customerId,
      limit: Number(limit),
      status: status as any,
    });

    res.json(invoices);
  } catch (error) {
    console.error('Error retrieving invoices:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// Get specific invoice
router.get('/invoices/:invoiceId', [
  param('invoiceId').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { invoiceId } = req.params;
    
    const invoice = await stripe.invoices.retrieve(invoiceId as string);
    res.json(invoice);
  } catch (error) {
    console.error('Error retrieving invoice:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// Get upcoming invoice
router.get('/customers/:customerId/upcoming-invoice', [
  param('customerId').isString().notEmpty(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { customerId } = req.params;
    
    const invoice = await stripe.invoices.retrieveUpcoming({
      customer: customerId,
    });

    res.json(invoice);
  } catch (error) {
    console.error('Error retrieving upcoming invoice:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

// =============================================================================
// PAYMENT INTENTS (for one-time payments)
// =============================================================================

// Create payment intent
router.post('/payment-intents', [
  body('amount').isInt({ min: 50 }).withMessage('Amount must be at least 50 cents'),
  body('currency').isString().isLength({ min: 3, max: 3 }),
  body('customer').optional().isString(),
  body('payment_method').optional().isString(),
  body('metadata').optional().isObject(),
], validateRequest, async (req: Request, res: Response) => {
  try {
    const { amount, currency, customer, payment_method, metadata } = req.body;

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency,
      customer,
      payment_method,
      metadata,
      automatic_payment_methods: {
        enabled: true,
      },
    });

    res.status(201).json(paymentIntent);
  } catch (error) {
    console.error('Error creating payment intent:', error);
    res.status(500).json({ error: handleStripeError(error) });
  }
});

export default router;
