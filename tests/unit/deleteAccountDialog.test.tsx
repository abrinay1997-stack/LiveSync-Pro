import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Eliminar la cuenta: el botón solo se habilita con el correo escrito tal cual, el servidor decide (suscripción vigente, equipo
// con miembros) y su motivo se muestra en español; al borrarse, la app cierra la sesión local.
const mocks = vi.hoisted(() => ({ deleteAccount: vi.fn() }));
vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return { ...actual, api: { ...actual.api, deleteAccount: mocks.deleteAccount } };
});

import { ApiError } from '../../lib/api';
import { DeleteAccountDialog } from '../../components/account/DeleteAccountDialog';

const EMAIL = 'ana@example.com';
const mount = () => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  render(<DeleteAccountDialog email={EMAIL} onClose={onClose} onDeleted={onDeleted} />);
  return { onClose, onDeleted, input: screen.getByLabelText('Correo de la cuenta para confirmar') as HTMLInputElement, btn: () => screen.getByRole('button', { name: /Eliminar definitivamente/ }) as HTMLButtonElement };
};

describe('diálogo «Eliminar mi cuenta»', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('explica qué se borra y qué se conserva', () => {
    mount();
    expect(screen.getByText(/Se borra de inmediato y no se puede deshacer/)).toBeInTheDocument();
    expect(screen.getByText(/Se conserva, sin datos personales/)).toBeInTheDocument();
  });

  it('el botón solo se habilita con el correo de la cuenta (sin importar mayúsculas ni espacios)', () => {
    const { input, btn } = mount();
    expect(btn().disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'otra@example.com' } });
    expect(btn().disabled).toBe(true);
    fireEvent.change(input, { target: { value: `  ${EMAIL.toUpperCase()} ` } });
    expect(btn().disabled).toBe(false);
  });

  it('borra, avisa a la app y no llama al servidor sin confirmar', async () => {
    mocks.deleteAccount.mockResolvedValue({ ok: true });
    const { input, btn, onDeleted } = mount();
    fireEvent.click(btn());
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: EMAIL } });
    fireEvent.click(btn());
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(mocks.deleteAccount).toHaveBeenCalledWith(EMAIL);
  });

  it.each([
    ['SUBSCRIPTION_ACTIVE', /Cancela primero tu suscripción/],
    ['TEAM_HAS_MEMBERS', /Elimina a los miembros de tu equipo/],
  ])('si el servidor responde %s muestra qué hacer y NO cierra la sesión', async (code, text) => {
    mocks.deleteAccount.mockRejectedValue(new ApiError(409, code, 'mensaje del servidor'));
    const { input, btn, onDeleted } = mount();
    fireEvent.change(input, { target: { value: EMAIL } });
    fireEvent.click(btn());
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(btn().disabled).toBe(false); // se puede reintentar
  });

  it('cancelar cierra sin llamar al servidor', () => {
    const { onClose } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalled();
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
  });
});
