import type {
  FunctionValidateRequest,
  FunctionValidateResponse,
  SimulationRecord,
  SimulationRecordCreate,
  SimulationRecordUpdate,
  ConfigTemplate,
  PaginatedResponse,
  HistoryQueryParams,
} from '../../shared/types';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`API Error: ${response.status} - ${errorText}`);
    }

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      return await response.json();
    }

    return {} as T;
  } catch (error) {
    console.error(`API Request failed: ${endpoint}`, error);
    throw error;
  }
}

export const api = {
  validateFunction: async (
    data: FunctionValidateRequest
  ): Promise<FunctionValidateResponse> => {
    return request<FunctionValidateResponse>('/api/validate-function', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  getAllowedFunctions: async (): Promise<string[]> => {
    return request<string[]>('/api/allowed-functions');
  },

  getSimulationHistory: async (
    params: HistoryQueryParams = {}
  ): Promise<PaginatedResponse<SimulationRecord>> => {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set('page', params.page.toString());
    if (params.pageSize) searchParams.set('pageSize', params.pageSize.toString());
    if (params.startDate) searchParams.set('startDate', params.startDate);
    if (params.endDate) searchParams.set('endDate', params.endDate);
    if (params.status) searchParams.set('status', params.status);
    if (params.search) searchParams.set('search', params.search);

    const queryString = searchParams.toString();
    const endpoint = queryString
      ? `/api/simulation-history?${queryString}`
      : '/api/simulation-history';

    return request<PaginatedResponse<SimulationRecord>>(endpoint);
  },

  getSimulationRecord: async (id: string): Promise<SimulationRecord> => {
    return request<SimulationRecord>(`/api/simulation-history/${id}`);
  },

  createSimulationRecord: async (
    data: SimulationRecordCreate
  ): Promise<SimulationRecord> => {
    return request<SimulationRecord>('/api/simulation-history', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateSimulationRecord: async (
    id: string,
    data: SimulationRecordUpdate
  ): Promise<SimulationRecord> => {
    return request<SimulationRecord>(`/api/simulation-history/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  deleteSimulationRecord: async (id: string): Promise<void> => {
    return request<void>(`/api/simulation-history/${id}`, {
      method: 'DELETE',
    });
  },

  getConfigTemplates: async (): Promise<ConfigTemplate[]> => {
    return request<ConfigTemplate[]>('/api/config-templates');
  },

  getDefaultConfig: async (): Promise<ConfigTemplate> => {
    return request<ConfigTemplate>('/api/config-templates/default');
  },

  createConfigTemplate: async (
    data: Omit<ConfigTemplate, 'id' | 'createdAt'>
  ): Promise<ConfigTemplate> => {
    return request<ConfigTemplate>('/api/config-templates', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  healthCheck: async (): Promise<{ status: string }> => {
    return request<{ status: string }>('/health');
  },
};
