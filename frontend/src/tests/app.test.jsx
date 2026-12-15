import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { ProjectsPage } from '../pages/ProjectsPage.jsx';
import { EndpointsPage } from '../pages/EndpointsPage.jsx';
import { DeliveriesPage } from '../pages/DeliveriesPage.jsx';
import { AiAssistantPage } from '../pages/AiAssistantPage.jsx';
import * as apiModule from '../services/api.js';

function renderWithProviders(ui, { initialEntries = ['/'] } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe('Relay Frontend (8-View Console)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('validates LoginPage inputs and submits credentials', async () => {
    const user = userEvent.setup();
    const loginSpy = vi
      .spyOn(apiModule.authApi, 'login')
      .mockResolvedValue({
        data: {
          token: 'jwt_test_123',
          user: { id: 'usr_1', name: 'Alice', email: 'alice@example.com' },
        },
      });

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/projects" element={<div>Projects View Reached</div>} />
      </Routes>,
      { initialEntries: ['/login'] }
    );

    await user.click(screen.getByRole('button', { name: /Sign in/i }));
    expect(await screen.findByText(/Enter a valid email address/i)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('you@company.com'), 'alice@example.com');
    await user.type(screen.getByPlaceholderText('••••••••'), 'Password123!');
    await user.click(screen.getByRole('button', { name: /Sign in/i }));

    await waitFor(() => expect(loginSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Projects View Reached')).toBeInTheDocument();
  });

  it('renders ProjectsPage and creates a project inline', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiModule.projectsApi, 'list').mockResolvedValue({
      data: {
        projects: [
          {
            id: 'prj_1',
            name: 'Checkout Service',
            slug: 'checkout-service',
            description: 'Payment events',
            createdAt: '2026-01-01T00:00:00.000Z',
            _count: { events: 12, endpoints: 2, deliveries: 24, apiKeys: 1 },
          },
        ],
      },
    });
    const createSpy = vi
      .spyOn(apiModule.projectsApi, 'create')
      .mockResolvedValue({ data: { project: { id: 'prj_2', name: 'Billing' } } });

    renderWithProviders(
      <Routes>
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<div>Created Project Overview</div>} />
      </Routes>,
      { initialEntries: ['/projects'] }
    );

    expect(await screen.findByText('Checkout Service')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /New Project/i }));
    await user.type(screen.getByPlaceholderText(/Payments Production/i), 'Billing');
    await user.click(screen.getByRole('button', { name: /Create Project/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Created Project Overview')).toBeInTheDocument();
  });

  it('renders EndpointsPage with inline subscriptions', async () => {
    vi.spyOn(apiModule.endpointsApi, 'list').mockResolvedValue({
      data: {
        endpoints: [
          {
            id: 'ep_1',
            url: 'https://hooks.example.com/events',
            description: 'Primary receiver',
            isActive: true,
            _count: { deliveries: 5 },
            subscriptions: [{ id: 'sub_1', eventType: 'order.created' }],
          },
        ],
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/projects/:projectId/endpoints" element={<EndpointsPage />} />
      </Routes>,
      { initialEntries: ['/projects/prj_1/endpoints'] }
    );

    expect(await screen.findByText('https://hooks.example.com/events')).toBeInTheDocument();
    expect(screen.getByText('order.created')).toBeInTheDocument();
  });

  it('renders DeliveriesPage and filters delivery logs by status', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiModule.endpointsApi, 'list').mockResolvedValue({
      data: { endpoints: [] },
    });
    const listDeliveriesSpy = vi
      .spyOn(apiModule.deliveriesApi, 'list')
      .mockResolvedValue({
        data: {
          items: [
            {
              id: 'del_1',
              eventId: 'evt_1',
              status: 'FAILED',
              lastStatusCode: 503,
              attemptCount: 1,
              maxAttempts: 6,
              createdAt: '2026-01-01T00:00:00.000Z',
              event: { eventType: 'order.created' },
              endpoint: { url: 'https://hooks.example.com/events' },
            },
          ],
          pagination: { page: 1, totalPages: 1, total: 1 },
        },
      });

    renderWithProviders(
      <Routes>
        <Route path="/projects/:projectId/deliveries" element={<DeliveriesPage />} />
      </Routes>,
      { initialEntries: ['/projects/prj_1/deliveries'] }
    );

    expect(await screen.findByText('evt_1')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'FAILED');
    await waitFor(() =>
      expect(listDeliveriesSpy).toHaveBeenLastCalledWith(
        'prj_1',
        expect.objectContaining({ status: 'FAILED' })
      )
    );
  });

  it('renders AiAssistantPage and displays grounded answers with citations', async () => {
    const user = userEvent.setup();
    const askSpy = vi.spyOn(apiModule.aiApi, 'ask').mockResolvedValue({
      data: {
        answer: 'Delivery del_101 failed with HTTP 503.',
        insufficientEvidence: false,
        citations: [
          { sourceType: 'DELIVERY', sourceId: 'del_101', title: 'Delivery del_101 (FAILED)' },
        ],
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/projects/:projectId/ai" element={<AiAssistantPage />} />
      </Routes>,
      { initialEntries: ['/projects/prj_1/ai'] }
    );

    await user.type(screen.getByPlaceholderText(/Why did event evt_101 fail/i), 'Why did del_101 fail?');
    await user.click(screen.getByRole('button', { name: /^Ask$/i }));

    await waitFor(() => expect(askSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Delivery del_101 failed with HTTP 503/i)).toBeInTheDocument();
    expect(screen.getByText(/DELIVERY:del_101/i)).toBeInTheDocument();
  });
});
