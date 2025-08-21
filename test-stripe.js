// Minimal Stripe test to isolate authentication issue
require('dotenv').config();
const Stripe = require('stripe');

console.log('🔍 Testing Stripe Authentication...');
console.log('Environment loaded:', !!process.env.STRIPE_SECRET_KEY);
console.log('Key starts with sk_test:', process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_'));
console.log('Key length:', process.env.STRIPE_SECRET_KEY?.length);

// Test with your exact key
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: '2023-10-16',
});

async function testStripe() {
  try {
    console.log('\n🧪 Testing Stripe API...');
    
    // Simple test - just list customers (should work with any valid key)
    const customers = await stripe.customers.list({ limit: 1 });
    console.log('✅ SUCCESS! Stripe authentication working');
    console.log('Customers found:', customers.data.length);
    
    // Test creating a simple customer
    const testCustomer = await stripe.customers.create({
      email: 'test@example.com',
      name: 'Test User'
    });
    console.log('✅ Customer created successfully:', testCustomer.id);
    
    // Clean up - delete test customer
    await stripe.customers.del(testCustomer.id);
    console.log('✅ Test customer deleted');
    
  } catch (error) {
    console.error('❌ STRIPE ERROR:');
    console.error('Type:', error.type);
    console.error('Message:', error.message);
    console.error('Code:', error.code);
    console.error('Status:', error.statusCode);
    console.error('Raw error:', error.raw?.message);
  }
}

testStripe();
