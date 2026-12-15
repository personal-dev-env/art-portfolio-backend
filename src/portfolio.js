const photo = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1000&q=85`;
export const portfolio = {
  classes: [
    { id: 'little-creators', title: 'Little Creators', ages: 'AGES 6–12', category: 'PLAY & DISCOVER', description: 'Big ideas for little hands. A playful introduction to drawing, colour, and making things your own.', schedule: 'Ask about upcoming sessions', image: photo('photo-1513364776144-60967b0f800f') },
    { id: 'young-artists', title: 'Young Artists', ages: 'AGES 13–18', category: 'EXPLORE & DEVELOP', description: 'Build your skills, explore new materials, and develop a creative voice that feels like you.', schedule: 'Ask about upcoming sessions', image: photo('photo-1513475382585-d06e58bcb0e0') },
    { id: 'creative-adults', title: 'Creative Evenings', ages: 'ADULTS · ALL LEVELS', category: 'UNWIND & CREATE', description: 'A little time for yourself. Slow down, pick up a brush, and rediscover the joy of making.', schedule: 'Ask about upcoming sessions', image: photo('photo-1460661419201-fd4cecdf8a8b') }
  ],
  artworks: [
    { id: 'colour-studies', title: 'Conversations in colour', medium: 'Mixed media', category: 'Painting', image: photo('photo-1541961017774-22349e4a1262') },
    { id: 'quiet-moments', title: 'Quiet moments', medium: 'Watercolour', category: 'Painting', image: photo('photo-1579783902614-a3fb3927b6a5') },
    { id: 'creative-practice', title: 'A creative practice', medium: 'Studio study', category: 'Drawing', image: photo('photo-1513364776144-60967b0f800f') },
    { id: 'new-perspectives', title: 'New perspectives', medium: 'Mixed media study', category: 'Student work', image: photo('photo-1513475382585-d06e58bcb0e0') },
    { id: 'in-bloom', title: 'In full bloom', medium: 'Acrylic study', category: 'Painting', image: photo('photo-1578301978693-85fa9c0320b9') },
    { id: 'first-marks', title: 'Every mark matters', medium: 'Creative exploration', category: 'Student work', image: photo('photo-1460661419201-fd4cecdf8a8b') }
  ]
};
