import express from 'express';
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { handleStripeError } from '../utils/stripe';

// Initialize Stripe with debug logging
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
console.log('🔑 Webhook Stripe secret key loaded:', stripeSecretKey ? `${stripeSecretKey.substring(0, 12)}...` : 'NOT FOUND');

if (!stripeSecretKey) {
  throw new Error('STRIPE_SECRET_KEY environment variable is not set');
}

const stripe = new Stripe(stripeSecretKey, {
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
    console.log('✅ Supabase client initialized successfully in webhooks');
  } else {
    console.warn('⚠️ Supabase configuration missing - webhook sync disabled');
  }
} catch (error) {
  console.error('❌ Failed to initialize Supabase client in webhooks:', error);
  console.log('🔄 Continuing without webhook user sync');
}

const router = express.Router();

// Stripe webhook endpoint
router.post('/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;

  let event: Stripe.Event;

  try {
    // Verify webhook signature
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    res.status(400).send(`Webhook Error: ${err.message}`);
    return;
  }

  console.log(`Received webhook: ${event.type}`);

  try {
    // Handle the event
    switch (event.type) {
      case 'customer.created':
        await handleCustomerCreated(event.data.object as Stripe.Customer);
        break;

      case 'customer.updated':
        await handleCustomerUpdated(event.data.object as Stripe.Customer);
        break;

      case 'customer.deleted':
        await handleCustomerDeleted(event.data.object as Stripe.Customer);
        break;

      case 'customer.subscription.created':
        await handleSubscriptionCreated(event.data.object as Stripe.Subscription);
        break;

      case 'customer.subscription.updated':
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;

      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;

      case 'invoice.payment_succeeded':
        await handleInvoicePaymentSucceeded(event.data.object as Stripe.Invoice);
        break;

      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);
        break;

      case 'payment_method.attached':
        await handlePaymentMethodAttached(event.data.object as Stripe.PaymentMethod);
        break;

      case 'payment_method.detached':
        await handlePaymentMethodDetached(event.data.object as Stripe.PaymentMethod);
        break;

      case 'setup_intent.succeeded':
        await handleSetupIntentSucceeded(event.data.object as Stripe.SetupIntent);
        break;

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Error handling webhook:', error);
    res.status(500).json({ error: 'Webhook handler failed' });
  }
});

// =============================================================================
// WEBHOOK HANDLERS
// =============================================================================

async function handleCustomerCreated(customer: Stripe.Customer) {
  console.log('Customer created:', customer.id);
  
  if (customer.metadata?.userId) {
    await supabase
      .from('profiles')
      .update({ 
        stripe_customer_id: customer.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', customer.metadata.userId);
  }
}

async function handleCustomerUpdated(customer: Stripe.Customer) {
  console.log('Customer updated:', customer.id);
  
  // Update any relevant user profile information
  if (customer.metadata?.userId) {
    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (customer.email) {
      updateData.email = customer.email;
    }

    if (customer.name) {
      updateData.full_name = customer.name;
    }

    if (customer.phone) {
      updateData.phone = customer.phone;
    }

    await supabase
      .from('profiles')
      .update(updateData)
      .eq('id', customer.metadata.userId);
  }
}

async function handleCustomerDeleted(customer: Stripe.Customer) {
  console.log('Customer deleted:', customer.id);
  
  // Clear Stripe customer ID from user profile
  await supabase
    .from('profiles')
    .update({ 
      stripe_customer_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq('stripe_customer_id', customer.id);
}

async function handleSubscriptionCreated(subscription: Stripe.Subscription) {
  console.log('Subscription created:', subscription.id);
  
  const customerId = typeof subscription.customer === 'string' 
    ? subscription.customer 
    : subscription.customer.id;

  // Find user by customer ID
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, user_type')
    .eq('stripe_customer_id', customerId)
    .single();

  if (profile) {
    // Determine user type from subscription
    const priceId = subscription.items.data[0]?.price.id;
    const userType = priceId ? getUserTypeFromPriceId(priceId) : null;

    await supabase
      .from('profiles')
      .update({
        stripe_subscription_id: subscription.id,
        user_type: userType || profile.user_type,
        subscription_status: 'active',
        subscription_expires_at: new Date(subscription.current_period_end * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', profile.id);
  }
}

async function handleSubscriptionUpdated(subscription: Stripe.Subscription) {
  console.log('Subscription updated:', subscription.id);
  
  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('stripe_subscription_id', subscription.id)
    .single();

  if (profile) {
    // Determine user type from subscription
    const priceId = subscription.items.data[0]?.price.id;
    const userType = priceId ? getUserTypeFromPriceId(priceId) : null;

    const updateData: any = {
      subscription_status: subscription.status,
      subscription_expires_at: new Date(subscription.current_period_end * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (userType) {
      updateData.user_type = userType;
    }

    // Handle cancellation
    if (subscription.cancel_at_period_end) {
      updateData.subscription_status = 'cancelled';
    }

    await supabase
      .from('profiles')
      .update(updateData)
      .eq('id', profile.id);
  }
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  console.log('Subscription deleted:', subscription.id);
  
  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('stripe_subscription_id', subscription.id)
    .single();

  if (profile) {
    await supabase
      .from('profiles')
      .update({
        stripe_subscription_id: null,
        user_type: 'piccolo', // Revert to free tier
        subscription_status: 'inactive',
        subscription_expires_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', profile.id);
  }
}

async function handleInvoicePaymentSucceeded(invoice: Stripe.Invoice) {
  console.log('Invoice payment succeeded:', invoice.id);
  
  if (invoice.subscription) {
    const subscriptionId = typeof invoice.subscription === 'string' 
      ? invoice.subscription 
      : invoice.subscription.id;

    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('stripe_subscription_id', subscriptionId)
      .single();

    if (profile) {
      await supabase
        .from('profiles')
        .update({
          subscription_status: 'active',
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
    }
  }
}

async function handleInvoicePaymentFailed(invoice: Stripe.Invoice) {
  console.log('Invoice payment failed:', invoice.id);
  
  if (invoice.subscription) {
    const subscriptionId = typeof invoice.subscription === 'string' 
      ? invoice.subscription 
      : invoice.subscription.id;

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, email, full_name')
      .eq('stripe_subscription_id', subscriptionId)
      .single();

    if (profile) {
      await supabase
        .from('profiles')
        .update({
          subscription_status: 'past_due',
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);

      // TODO: Send email notification about failed payment
      console.log(`Payment failed for user ${profile.id} (${profile.email})`);
    }
  }
}

async function handlePaymentMethodAttached(paymentMethod: Stripe.PaymentMethod) {
  console.log('Payment method attached:', paymentMethod.id);
  
  // Log payment method attachment for audit purposes
  // Could also trigger notifications or analytics events
}

async function handlePaymentMethodDetached(paymentMethod: Stripe.PaymentMethod) {
  console.log('Payment method detached:', paymentMethod.id);
  
  // Log payment method detachment for audit purposes
}

async function handleSetupIntentSucceeded(setupIntent: Stripe.SetupIntent) {
  console.log('Setup intent succeeded:', setupIntent.id);
  
  // Handle successful payment method setup
  // Could trigger welcome emails or onboarding flows
}

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

function getUserTypeFromPriceId(priceId: string): string | null {
  // Map Stripe price IDs to user types
  const priceToUserTypeMap: Record<string, string> = {
    'price_magnum_monthly': 'magnum',
    'price_jeroboam_monthly': 'jeroboam',
    'price_imperial_monthly': 'imperial',
    // Add your actual Stripe price IDs here
  };

  return priceToUserTypeMap[priceId] || null;
}

export default router;
