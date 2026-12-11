import { IResource } from '../models/Resource.model';

// Sample campus resources. Used by `npm run seed`, the E2E test server, and by the server
// itself when SEED_SAMPLE_DATA=true and the database has no resources yet (fresh deploy).
export const SAMPLE_RESOURCES: IResource[] = [
  { name: 'Study Room 302', type: 'ROOM', location: 'Snell Library, Floor 3', isAvailable: true },
  { name: 'Study Room 415', type: 'ROOM', location: 'Snell Library, Floor 4', isAvailable: false },
  {
    name: '3D Printer A',
    type: 'EQUIPMENT',
    location: 'Richards Hall, Makerspace',
    isAvailable: true,
  },
  { name: 'Robotics Lab 1', type: 'LAB', location: 'ISEC, Room 142', isAvailable: true },
];
