// Four squares, six options each. `share` is our estimate of how often an option gets picked;
// it is replaced by real counts after MEASURED_AFTER cards. Never reorder: picks are stored as indexes.
export const SLOTS = [
  { id: 'home', label: 'Home', ask: 'Where do you feel at home?', options: [
    { name: 'Window studio', word: 'Windowsill', share: 0.19 },
    { name: 'Shared flat', word: 'Full-Kettle', share: 0.13 },
    { name: 'Garden house', word: 'Garden-Gate', share: 0.27 },
    { name: 'Woods cabin', word: 'Woodsmoke', share: 0.22 },
    { name: 'Camper van', word: 'Open-Road', share: 0.11 },
    { name: 'Houseboat', word: 'Slow-River', share: 0.08 },
  ] },
  { id: 'ride', label: 'Ride', ask: 'How do you like to get around?', options: [
    { name: 'On foot', share: 0.18 },
    { name: 'Bicycle', share: 0.21 },
    { name: 'Kick scooter', share: 0.08 },
    { name: 'Train', share: 0.19 },
    { name: 'Little car', share: 0.27 },
    { name: 'Skateboard', share: 0.07 },
  ] },
  { id: 'food', label: 'Food', ask: 'What do you want for dinner tonight?', options: [
    { name: 'Noodle bowl', share: 0.23 },
    { name: 'Packed lunch box', share: 0.08 },
    { name: 'Pizza slice', share: 0.25 },
    { name: 'Tacos', share: 0.18 },
    { name: 'Big salad', share: 0.09 },
    { name: 'Home stew', share: 0.17 },
  ] },
  { id: 'dayoff', label: 'Day off', ask: 'A free day. What happens?', options: [
    { name: 'Sleeping in', word: 'Napper', share: 0.26 },
    { name: 'Hiking', word: 'Wanderer', share: 0.16 },
    { name: 'Gaming', word: 'Player', share: 0.2 },
    { name: 'Book and coffee', word: 'Bookworm', share: 0.17 },
    { name: 'Street market', word: 'Forager', share: 0.12 },
    { name: 'Painting', word: 'Maker', share: 0.09 },
  ] },
];
