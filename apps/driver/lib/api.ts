import { apiClient } from "@repo/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Request interceptor to dynamically inject the JWT token from AsyncStorage
apiClient.interceptors.request.use(
  async (config) => {
    try {
      const token = await AsyncStorage.getItem("driver_token");
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (e) {
      console.error("[Driver API Client] Error loading token from storage:", e);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export { apiClient };
