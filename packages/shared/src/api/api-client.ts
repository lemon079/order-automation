import axios, { AxiosInstance } from 'axios';
import { ApiRequestError } from './api-types';

export interface ApiClientConfig {
    baseURL: string;
    timeout?: number;
}

/**
 * Create a configured axios instance with cookie credentials and standardized
 * {@link ApiRequestError} rejections.
 */
export function createApiClient(config: ApiClientConfig): AxiosInstance {
    const instance = axios.create({
        baseURL: config.baseURL,
        timeout: config.timeout || 30000,
        headers: {
            'Content-Type': 'application/json',
        },
        withCredentials: true,
    });

    instance.interceptors.response.use(
        (response) => response,
        (error) => {
            if (error.response) {
                const data = error.response.data as
                    | { error?: unknown; details?: unknown }
                    | undefined;
                const message =
                    typeof data?.error === 'string' && data.error.length > 0
                        ? data.error
                        : error.message;
                return Promise.reject(
                    new ApiRequestError(error.response.status, message, data?.details)
                );
            }
            if (error.request) {
                return Promise.reject(
                    new ApiRequestError(0, 'Network error - no response from server')
                );
            }
            return Promise.reject(
                new ApiRequestError(
                    0,
                    error instanceof Error ? error.message : String(error)
                )
            );
        }
    );

    return instance;
}

/**
 * Resolve the API base URL from Next.js (`NEXT_PUBLIC_API_URL`) or Expo
 * (`EXPO_PUBLIC_API_URL`) env vars, falling back to relative URLs in browsers.
 */
export function getApiBaseUrl(): string {
    if (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) {
        return process.env.NEXT_PUBLIC_API_URL;
    }

    if (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL) {
        return process.env.EXPO_PUBLIC_API_URL;
    }

    if (typeof window !== 'undefined') {
        return '';
    }

    return 'http://localhost:3000';
}

export const apiClient = createApiClient({
    baseURL: getApiBaseUrl(),
});
