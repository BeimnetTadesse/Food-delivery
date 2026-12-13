// Superseded. Split into two scenarios, because one script could not do the job:
//
//   browse.js    cached read path  (restaurant-menu + Redis)
//   checkout.js  authenticated write path (order-payment)
//   compare.sh   runs either one at 1 replica then 2, and prints the comparison
//
// The original mixed only public reads, which never touch order-payment - so
// scaling order-payment could not change its numbers, and the single-versus-
// multi-replica experiment would have measured nothing.
throw new Error("Use tests/k6/browse.js or tests/k6/checkout.js (see tests/k6/compare.sh)");
