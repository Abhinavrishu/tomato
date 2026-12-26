// The made-up city: 8 areas of Bengaluru, a kitchen in each, and names for everyone.
// Used by session.ts. The API stores no menus and gives actors plain names, so they live here.

export type Dish = { name: string; price: number };

type Area = { area: string; lat: number; lng: number; kitchen: string; dishes: Dish[] };

// Prices are in paise: 12000 is ₹120.
export const AREAS: Area[] = [
  { area: "Malleshwaram", lat: 13.003, lng: 77.57, kitchen: "Filter Coffee House", dishes: [
    { name: "Benne dosa", price: 9000 }, { name: "Idli vada", price: 7000 }, { name: "Filter coffee", price: 4000 }] },
  { area: "Frazer Town", lat: 12.998, lng: 77.613, kitchen: "Mosque Road Grill", dishes: [
    { name: "Seekh kebab roll", price: 16000 }, { name: "Mutton biryani", price: 32000 }, { name: "Phirni", price: 8000 }] },
  { area: "Indiranagar", lat: 12.978, lng: 77.645, kitchen: "12th Main Pizza", dishes: [
    { name: "Margherita", price: 34000 }, { name: "Garlic bread", price: 15000 }, { name: "Lemon iced tea", price: 9000 }] },
  { area: "MG Road", lat: 12.972, lng: 77.603, kitchen: "Church Street Momos", dishes: [
    { name: "Steamed momos", price: 14000 }, { name: "Thukpa", price: 18000 }, { name: "Chilli paneer", price: 21000 }] },
  { area: "Basavanagudi", lat: 12.947, lng: 77.568, kitchen: "Gandhi Bazaar Meals", dishes: [
    { name: "South Indian meals", price: 13000 }, { name: "Bisi bele bath", price: 9500 }, { name: "Holige", price: 6000 }] },
  { area: "Koramangala", lat: 12.937, lng: 77.624, kitchen: "Fifth Block Biryani", dishes: [
    { name: "Chicken biryani", price: 26000 }, { name: "Veg biryani", price: 19000 }, { name: "Raita", price: 4000 }] },
  { area: "Jayanagar", lat: 12.921, lng: 77.587, kitchen: "Fourth Block Chaat", dishes: [
    { name: "Masala puri", price: 7000 }, { name: "Pav bhaji", price: 14000 }, { name: "Sweet lassi", price: 7000 }] },
  { area: "HSR Layout", lat: 12.909, lng: 77.643, kitchen: "Sector Seven Bowls", dishes: [
    { name: "Rajma rice bowl", price: 17000 }, { name: "Paneer tikka bowl", price: 22000 }, { name: "Buttermilk", price: 5000 }] },
];

export const RIDERS_PER_AREA = 3;
export const CUSTOMERS_PER_AREA = 4;
export const RIDER_CAPACITY = 2;

export const RIDER_NAMES = [
  "Ravi", "Meena", "Imran", "Suresh", "Lakshmi", "Joseph", "Farhan", "Kavya", "Manju", "Deepak",
  "Shabana", "Gopal", "Anil", "Rekha", "Vinod", "Salman", "Pooja", "Kiran", "Naveen", "Divya",
  "Yusuf", "Harish", "Geeta", "Prakash",
];

export const CUSTOMER_NAMES = [
  "Asha", "Rohan", "Fatima", "Vikram", "Nisha", "Arjun", "Priya", "Karthik", "Sana", "Rahul",
  "Ananya", "Thomas", "Megha", "Aditya", "Zoya", "Nikhil", "Shreya", "Varun", "Leela", "Sameer",
  "Isha", "Ganesh", "Ritu", "Akash", "Tanvi", "Mohan", "Noor", "Siddharth", "Pallavi", "Dev",
  "Maria", "Omkar",
];
