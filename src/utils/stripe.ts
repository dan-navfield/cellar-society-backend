import Stripe from 'stripe';

// =============================================================================
// VALIDATION FUNCTIONS
// =============================================================================

export function validateStripeCustomer(customer: any): boolean {
  return (
    customer &&
    typeof customer.id === 'string' &&
    typeof customer.email === 'string' &&
    customer.email.includes('@')
  );
}

export function validateStripePaymentMethod(paymentMethod: any): boolean {
  return (
    paymentMethod &&
    typeof paymentMethod.id === 'string' &&
    typeof paymentMethod.type === 'string'
  );
}

export function validateStripeSubscription(subscription: any): boolean {
  return (
    subscription &&
    typeof subscription.id === 'string' &&
    typeof subscription.status === 'string' &&
    Array.isArray(subscription.items?.data)
  );
}

// =============================================================================
// ERROR HANDLING
// =============================================================================

export function handleStripeError(error: any): string {
  console.error('Stripe error:', error);

  // Stripe-specific errors
  if (error.type) {
    switch (error.type) {
      case 'StripeCardError':
        return handleCardError(error);
      case 'StripeRateLimitError':
        return 'Too many requests made to the API too quickly. Please try again later.';
      case 'StripeInvalidRequestError':
        return error.message || 'Invalid parameters were supplied to Stripe API.';
      case 'StripeAPIError':
        return 'An error occurred with Stripe API. Please try again later.';
      case 'StripeConnectionError':
        return 'A network error occurred. Please check your connection and try again.';
      case 'StripeAuthenticationError':
        return 'Authentication with Stripe API failed. Please contact support.';
      default:
        return error.message || 'An unexpected error occurred with the payment system.';
    }
  }

  // Generic error handling
  if (error.message) {
    return error.message;
  }

  return 'An unexpected error occurred. Please try again.';
}

function handleCardError(error: any): string {
  switch (error.code) {
    case 'card_declined':
      return 'Your card was declined. Please try a different payment method.';
    case 'insufficient_funds':
      return 'Your card has insufficient funds. Please try a different payment method.';
    case 'expired_card':
      return 'Your card has expired. Please update your payment method.';
    case 'incorrect_cvc':
      return 'Your card\'s security code is incorrect.';
    case 'incorrect_number':
      return 'Your card number is incorrect.';
    case 'incorrect_zip':
      return 'Your card\'s zip code is incorrect.';
    case 'processing_error':
      return 'An error occurred while processing your card. Please try again.';
    case 'generic_decline':
      return 'Your card was declined. Please contact your bank or try a different payment method.';
    default:
      return error.message || 'Your card could not be processed. Please try again.';
  }
}

// =============================================================================
// FORMATTING FUNCTIONS
// =============================================================================

export function formatStripeAmount(amount: number, currency: string = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(amount / 100);
}

export function formatStripeDate(timestamp: number): string {
  return new Date(timestamp * 1000).toISOString();
}

// =============================================================================
// SUBSCRIPTION HELPERS
// =============================================================================

export function getSubscriptionStatus(subscription: Stripe.Subscription): {
  isActive: boolean;
  isTrialing: boolean;
  isPastDue: boolean;
  isCanceled: boolean;
  willCancelAtPeriodEnd: boolean;
} {
  return {
    isActive: subscription.status === 'active',
    isTrialing: subscription.status === 'trialing',
    isPastDue: subscription.status === 'past_due',
    isCanceled: subscription.status === 'canceled',
    willCancelAtPeriodEnd: subscription.cancel_at_period_end,
  };
}

export function calculateProrationAmount(
  currentPriceAmount: number,
  newPriceAmount: number,
  daysRemaining: number,
  totalDaysInPeriod: number
): number {
  const dailyCurrentAmount = currentPriceAmount / totalDaysInPeriod;
  const dailyNewAmount = newPriceAmount / totalDaysInPeriod;
  const refundAmount = dailyCurrentAmount * daysRemaining;
  const chargeAmount = dailyNewAmount * daysRemaining;
  
  return Math.round(chargeAmount - refundAmount);
}

// =============================================================================
// WEBHOOK VERIFICATION
// =============================================================================

export function verifyWebhookSignature(
  payload: string | Buffer,
  signature: string,
  secret: string,
  stripe: Stripe
): Stripe.Event {
  try {
    return stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (error: any) {
    throw new Error(`Webhook signature verification failed: ${error.message}`);
  }
}

// =============================================================================
// CUSTOMER HELPERS
// =============================================================================

export function getCustomerDefaultPaymentMethod(customer: Stripe.Customer): string | null {
  if (typeof customer.invoice_settings?.default_payment_method === 'string') {
    return customer.invoice_settings.default_payment_method;
  }
  
  if (customer.invoice_settings?.default_payment_method?.id) {
    return customer.invoice_settings.default_payment_method.id;
  }
  
  return null;
}

export function isCustomerDelinquent(customer: Stripe.Customer): boolean {
  return customer.delinquent === true;
}

// =============================================================================
// INVOICE HELPERS
// =============================================================================

export function getInvoiceStatus(invoice: Stripe.Invoice): {
  isPaid: boolean;
  isOpen: boolean;
  isDraft: boolean;
  isUncollectible: boolean;
  isVoid: boolean;
} {
  return {
    isPaid: invoice.status === 'paid',
    isOpen: invoice.status === 'open',
    isDraft: invoice.status === 'draft',
    isUncollectible: invoice.status === 'uncollectible',
    isVoid: invoice.status === 'void',
  };
}

// =============================================================================
// PAYMENT METHOD HELPERS
// =============================================================================

export function formatPaymentMethodForDisplay(paymentMethod: Stripe.PaymentMethod): {
  type: string;
  displayName: string;
  last4?: string;
  brand?: string;
  expiryMonth?: number;
  expiryYear?: number;
} {
  const result = {
    type: paymentMethod.type,
    displayName: 'Payment Method',
  };

  if (paymentMethod.type === 'card' && paymentMethod.card) {
    return {
      ...result,
      displayName: `${paymentMethod.card.brand.toUpperCase()} •••• ${paymentMethod.card.last4}`,
      last4: paymentMethod.card.last4,
      brand: paymentMethod.card.brand,
      expiryMonth: paymentMethod.card.exp_month,
      expiryYear: paymentMethod.card.exp_year,
    };
  }

  if (paymentMethod.type === 'us_bank_account' && paymentMethod.us_bank_account) {
    return {
      ...result,
      displayName: `${paymentMethod.us_bank_account.bank_name} •••• ${paymentMethod.us_bank_account.last4}`,
      last4: paymentMethod.us_bank_account.last4 || undefined,
    };
  }

  return result;
}

// =============================================================================
// PRICE AND PRODUCT HELPERS
// =============================================================================

export function getUserTypeFromStripePrice(priceId: string): string | undefined {
  // Map your actual Stripe price IDs to user types
  const priceToUserTypeMap: Record<string, string> = {
    'price_magnum_monthly': 'magnum',
    'price_jeroboam_monthly': 'jeroboam',
    'price_imperial_monthly': 'imperial',
    // Add your actual price IDs here
  };

  return priceToUserTypeMap[priceId] || undefined;
}

export function getStripePriceFromUserType(userType: string): string | undefined {
  // Map user types to your actual Stripe price IDs
  const userTypeToPriceMap: Record<string, string> = {
    'magnum': 'price_magnum_monthly',
    'jeroboam': 'price_jeroboam_monthly',
    'imperial': 'price_imperial_monthly',
  };

  return userTypeToPriceMap[userType] || undefined;
}

// =============================================================================
// METADATA HELPERS
// =============================================================================

export function sanitizeMetadata(metadata: Record<string, any>): Record<string, string> {
  const sanitized: Record<string, string> = {};
  
  for (const [key, value] of Object.entries(metadata)) {
    if (typeof value === 'string') {
      sanitized[key] = value;
    } else if (value !== null && value !== undefined) {
      sanitized[key] = String(value);
    }
  }
  
  return sanitized;
}

// =============================================================================
// RETRY HELPERS
// =============================================================================

export async function retryStripeOperation<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3,
  delay: number = 1000
): Promise<T> {
  let lastError: any;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error: any) {
      lastError = error;
      
      // Don't retry certain types of errors
      if (error.type === 'StripeCardError' || error.type === 'StripeInvalidRequestError') {
        throw error;
      }
      
      if (attempt === maxRetries) {
        break;
      }
      
      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, delay * attempt));
    }
  }
  
  throw lastError;
}
