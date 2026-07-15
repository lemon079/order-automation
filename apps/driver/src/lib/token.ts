import { Preferences } from '@capacitor/preferences';

const JWT_KEY = 'driver_jwt';
const DRIVER_DATA_KEY = 'driver_data';

export async function saveToken(token: string): Promise<void> {
  await Preferences.set({ key: JWT_KEY, value: token });
}

export async function getToken(): Promise<string | null> {
  const { value } = await Preferences.get({ key: JWT_KEY });
  return value;
}

export async function clearToken(): Promise<void> {
  await Preferences.remove({ key: JWT_KEY });
}

export interface DriverData {
  id: string;
  name: string;
  phone_number: string;
  whatsapp_number: string;
}

export async function saveDriverData(driver: DriverData): Promise<void> {
  await Preferences.set({ key: DRIVER_DATA_KEY, value: JSON.stringify(driver) });
}

export async function getDriverData(): Promise<DriverData | null> {
  const { value } = await Preferences.get({ key: DRIVER_DATA_KEY });
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export async function clearDriverData(): Promise<void> {
  await Preferences.remove({ key: DRIVER_DATA_KEY });
}
