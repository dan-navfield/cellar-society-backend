# 🍷 Cellar Society Backend

Production-ready Node.js/Express backend with comprehensive Stripe payment integration for the Cellar Society mobile app.

## 🚀 Features

- **Complete Stripe Integration**: Customer management, payment methods, subscriptions, invoices
- **Real-time Webhooks**: Automatic subscription and payment status updates
- **Secure API**: Rate limiting, CORS, helmet security, input validation
- **Supabase Integration**: Seamless user profile and subscription data sync
- **TypeScript**: Full type safety and modern development experience
- **Production Ready**: Error handling, logging, monitoring, and deployment ready

## 📋 Prerequisites

- Node.js 18+ 
- npm or yarn
- Stripe account with test/live keys
- Supabase project
- Stripe CLI (for webhook testing)

## ⚡ Quick Start

### 1. Install Dependencies

```bash
cd backend
npm install
```

### 2. Environment Setup

```bash
# Copy environment template
cp .env.example .env

# Edit .env with your actual keys
nano .env
```

Required environment variables:
- `STRIPE_SECRET_KEY`: Your Stripe secret key
- `STRIPE_WEBHOOK_SECRET`: Webhook endpoint secret from Stripe CLI
- `SUPABASE_URL`: Your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key

### 3. Start Development Server

```bash
# Start the backend server
npm run dev

# In another terminal, start Stripe webhook forwarding
npm run stripe:listen
```

The server will start on `http://localhost:3000`

## 🔧 API Endpoints

### Customer Management
- `POST /api/stripe/customers` - Create customer
- `GET /api/stripe/customers/:id` - Get customer
- `PUT /api/stripe/customers/:id` - Update customer

### Payment Methods
- `GET /api/stripe/customers/:id/payment-methods` - List payment methods
- `POST /api/stripe/payment-methods/attach` - Attach payment method
- `POST /api/stripe/payment-methods/:id/detach` - Detach payment method
- `PUT /api/stripe/customers/:id/default-payment-method` - Set default

### Subscriptions
- `POST /api/stripe/subscriptions` - Create subscription
- `GET /api/stripe/subscriptions/:id` - Get subscription
- `PUT /api/stripe/subscriptions/:id` - Update subscription
- `DELETE /api/stripe/subscriptions/:id` - Cancel subscription

### Invoices
- `GET /api/stripe/customers/:id/invoices` - List customer invoices
- `GET /api/stripe/invoices/:id` - Get specific invoice
- `GET /api/stripe/customers/:id/upcoming-invoice` - Get upcoming invoice

### Webhooks
- `POST /api/webhooks/stripe` - Stripe webhook endpoint

## 🔐 Security Features

- **Rate Limiting**: 100 requests per 15 minutes per IP
- **CORS**: Configurable allowed origins
- **Helmet**: Security headers
- **Input Validation**: Express-validator for all endpoints
- **Error Handling**: Comprehensive Stripe error handling
- **Webhook Verification**: Stripe signature verification

## 🧪 Testing Webhooks

```bash
# Install Stripe CLI
brew install stripe/stripe-cli/stripe

# Login to Stripe
stripe login

# Forward webhooks to local server
stripe listen --forward-to localhost:3000/api/webhooks/stripe

# Test webhook events
stripe trigger customer.subscription.created
stripe trigger invoice.payment_succeeded
```

## 📊 Monitoring & Logging

The backend includes comprehensive logging:
- Request/response logging with Morgan
- Stripe webhook event logging
- Error tracking and reporting
- Performance monitoring ready

## 🚀 Deployment

### Environment Variables for Production

```bash
NODE_ENV=production
PORT=3000
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
SUPABASE_URL=https://...
SUPABASE_SERVICE_ROLE_KEY=...
ALLOWED_ORIGINS=https://your-app.com
```

### Build and Start

```bash
# Build TypeScript
npm run build

# Start production server
npm start
```

## 🔄 Webhook Events Handled

- `customer.created` - Sync customer data to Supabase
- `customer.updated` - Update user profile information
- `customer.deleted` - Clean up customer references
- `customer.subscription.created` - Activate user subscription
- `customer.subscription.updated` - Update subscription status
- `customer.subscription.deleted` - Deactivate subscription
- `invoice.payment_succeeded` - Confirm payment success
- `invoice.payment_failed` - Handle payment failures
- `payment_method.attached` - Log payment method changes
- `payment_method.detached` - Log payment method removal

## 🛠 Development

```bash
# Development with auto-reload
npm run dev

# Type checking
npm run build

# Linting
npm run lint

# Testing
npm test
```

## 📱 Frontend Integration

Update your React Native app's Stripe service to point to this backend:

```typescript
// In your app's config/stripe.ts
export const STRIPE_CONFIG = {
  publishableKey: 'pk_test_...',
  serverUrl: 'http://localhost:3000', // Development
  // serverUrl: 'https://your-api.com', // Production
};
```

## 🔧 Troubleshooting

### Common Issues

1. **Webhook signature verification failed**
   - Ensure `STRIPE_WEBHOOK_SECRET` matches Stripe CLI output
   - Check that raw body is being passed to webhook endpoint

2. **CORS errors**
   - Add your app's URL to `ALLOWED_ORIGINS` in production
   - For development, localhost origins are automatically allowed

3. **Database connection issues**
   - Verify Supabase URL and service role key
   - Check network connectivity to Supabase

### Debug Mode

Set `NODE_ENV=development` and `LOG_LEVEL=debug` for verbose logging.

## 📄 License

MIT License - see LICENSE file for details.
