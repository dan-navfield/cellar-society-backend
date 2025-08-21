import express, { Request, Response } from 'express';
import { stripe, supabase } from '../app';

const router = express.Router();

// Stripe webhook endpoint
router.post('/stripe', async (req: Request, res: Response): Promise<void> => {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;

  let event;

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
      case 'customer.subscription.created':
        await handleSubscriptionCreated(event.data.object);
        break;
      case 'customer.subscription.updated':
        await handleSubscriptionUpdated(event.data.object);
        break;
      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(event.data.object);
        break;
      case 'invoice.payment_succeeded':
        await handleInvoicePaymentSucceeded(event.data.object);
        break;
      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(event.data.object);
        break;
      case 'customer.created':
        await handleCustomerCreated(event.data.object);
        break;
      case 'customer.updated':
        await handleCustomerUpdated(event.data.object);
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

async function handleSubscriptionCreated(subscription: any): Promise<void> {
  console.log('Subscription created:', subscription.id);
  
  if (subscription.metadata?.userId) {
    await supabase
      .from('profiles')
      .update({
        stripe_subscription_id: subscription.id,
        subscription_status: subscription.status,
        user_type: mapSubscriptionToUserType(subscription)
      })
      .eq('id', subscription.metadata.userId);
  }
}

async function handleSubscriptionUpdated(subscription: any): Promise<void> {
  console.log('Subscription updated:', subscription.id);
  
  if (subscription.metadata?.userId) {
    await supabase
      .from('profiles')
      .update({
        subscription_status: subscription.status,
        user_type: mapSubscriptionToUserType(subscription)
      })
      .eq('stripe_subscription_id', subscription.id);
  }
}

async function handleSubscriptionDeleted(subscription: any): Promise<void> {
  console.log('Subscription deleted:', subscription.id);
  
  await supabase
    .from('profiles')
    .update({
      stripe_subscription_id: null,
      subscription_status: 'canceled',
      user_type: 'free'
    })
    .eq('stripe_subscription_id', subscription.id);
}

async function handleInvoicePaymentSucceeded(invoice: any): Promise<void> {
  console.log('Invoice payment succeeded:', invoice.id);
  
  if (invoice.subscription) {
    const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
    if (subscription.metadata?.userId) {
      await supabase
        .from('profiles')
        .update({
          subscription_status: 'active',
          user_type: mapSubscriptionToUserType(subscription)
        })
        .eq('id', subscription.metadata.userId);
    }
  }
}

async function handleInvoicePaymentFailed(invoice: any): Promise<void> {
  console.log('Invoice payment failed:', invoice.id);
  
  if (invoice.subscription) {
    const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
    if (subscription.metadata?.userId) {
      await supabase
        .from('profiles')
        .update({
          subscription_status: 'past_due'
        })
        .eq('id', subscription.metadata.userId);
    }
  }
}

async function handleCustomerCreated(customer: any): Promise<void> {
  console.log('Customer created:', customer.id);
  
  if (customer.metadata?.userId) {
    await supabase
      .from('profiles')
      .update({
        stripe_customer_id: customer.id
      })
      .eq('id', customer.metadata.userId);
  }
}

async function handleCustomerUpdated(customer: any): Promise<void> {
  console.log('Customer updated:', customer.id);
  // Handle customer updates if needed
}

// Helper function to map subscription to user type
function mapSubscriptionToUserType(subscription: any): string {
  if (!subscription.items?.data?.length) return 'free';
  
  const priceId = subscription.items.data[0].price.id;
  
  // Map price IDs to user types based on your Stripe configuration
  if (priceId === process.env.STRIPE_PRICE_MAGNUM) return 'magnum';
  if (priceId === process.env.STRIPE_PRICE_RESERVE) return 'reserve';
  if (priceId === process.env.STRIPE_PRICE_CELLAR_MASTER) return 'cellar_master';
  
  return 'free';
}

export default router;
