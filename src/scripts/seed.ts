import mongoose from 'mongoose';

import { connectDatabase } from '../config/database';
import { ReservationModel } from '../models/Reservation.model';
import { ResourceModel } from '../models/Resource.model';
import { SAMPLE_RESOURCES } from '../config/sampleResources';

// Dev-only script: wipes resources and reservations and loads the sample resources from
// config/sampleResources.ts. Run with `npm run seed`. Not part of the request path,
// which is why it talks to the models directly.

async function seed(): Promise<void> {
  await connectDatabase();

  await ReservationModel.deleteMany({});
  await ResourceModel.deleteMany({});
  const created = await ResourceModel.insertMany(SAMPLE_RESOURCES);

  console.log('Seeded resources:');
  for (const doc of created) {
    console.log(`  ${doc._id.toString()}  ${doc.type}  ${doc.name}`);
  }

  await mongoose.disconnect();
}

seed().catch(async (error: unknown) => {
  console.error('Seeding failed:', error);
  await mongoose.disconnect();
  process.exit(1);
});
