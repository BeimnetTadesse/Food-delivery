// The one list of menu categories.
//
// It used to be written out twice — once in the Mongoose schema and once in the
// zod validator — and the two drifted apart when the catalogue was localised:
// the model accepted the Ethiopian categories while the validator still only
// accepted the Indian ones, so every attempt to add a local dish was rejected
// with "Invalid Input Data" before it ever reached the database. Both now
// import this array, so they cannot disagree again.
export const CATEGORIES = [
  "Snacks",
  "Pizza",
  "Burgers",
  "Sandwiches",
  "Rolls",
  "Injera & Wot",
  "Tibs",
  "Shiro & Fasting",
  "Kitfo",
  "Chinese",
  "Pasta",
  "Salads",
  "Desserts",
  "Ice Cream",
  "Cakes",
  "Beverages",
  "Tea & Coffee",
  "Juices",
  "Shakes",
  "Chicken",
  "Vegan",
  "Street Food",
  "Healthy Food",
  "Breakfast",
  "Combo Meals",
  "Other",
];
