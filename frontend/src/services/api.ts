// ABOUTME: API service wrapper with SecureStore integration for JWT tokens
// ABOUTME: Handles authentication and authenticated requests to Cloudflare Workers backend

import * as SecureStore from 'expo-secure-store';

const API_URL = process.env.EXPO_PUBLIC_API_URL;

interface LoginResponse {
  token: string;
  role: string;
  user: {
    id: number;
    email: string;
    name: string | null;
  };
}

interface ErrorResponse {
  error: string;
}

class ApiService {
  private async getHeaders(): Promise<HeadersInit> {
    const token = await SecureStore.getItemAsync('auth_token');
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async login(email: string, password: string): Promise<LoginResponse | ErrorResponse> {
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        return data as ErrorResponse;
      }

      return data as LoginResponse;
    } catch (error) {
      console.error('Login error:', error);
      return { error: 'Network error. Please check your connection.' };
    }
  }

  async get(endpoint: string): Promise<any> {
    try {
      const headers = await this.getHeaders();
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'GET',
        headers,
      });

      if (response.status === 401) {
        console.warn('Session expired');
        await SecureStore.deleteItemAsync('auth_token');
        return { error: 'Session expired. Please login again.' };
      }

      return await response.json();
    } catch (error) {
      console.error('API GET error:', error);
      return { error: 'Network error. Please check your connection.' };
    }
  }

  async post(endpoint: string, body: any): Promise<any> {
    try {
      const headers = await this.getHeaders();
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (response.status === 401) {
        console.warn('Session expired');
        await SecureStore.deleteItemAsync('auth_token');
        return { error: 'Session expired. Please login again.' };
      }

      return await response.json();
    } catch (error) {
      console.error('API POST error:', error);
      return { error: 'Network error. Please check your connection.' };
    }
  }

  async logout(): Promise<void> {
    await SecureStore.deleteItemAsync('auth_token');
  }

  // Device Registration
  async registerDevice(deviceId: string, expoPushToken: string | null): Promise<any> {
    return this.post('/api/device/register', { deviceId, expoPushToken });
  }

  // Session Management (Admin)
  async createSession(intervalMinutes: number): Promise<any> {
    return this.post('/api/sessions/create', { intervalMinutes });
  }

  async startSession(sessionId: number): Promise<any> {
    return this.post(`/api/sessions/${sessionId}/start`, {});
  }

  async stopSession(sessionId: number): Promise<any> {
    return this.post(`/api/sessions/${sessionId}/stop`, {});
  }

  async getCurrentSession(): Promise<any> {
    return this.get('/api/sessions/current');
  }

  // Check-In (Client)
  async getCurrentCheckIn(): Promise<any> {
    return this.get('/api/checkins/current');
  }

  async completeCheckIn(checkInId: number): Promise<any> {
    return this.post(`/api/checkins/${checkInId}/complete`, {});
  }
}

export const api = new ApiService();
