import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Counter } from '../src/Counter';

describe('Counter', () => {
  it('incrementa', async () => {
    render(<Counter />);
    await userEvent.click(screen.getByText('+'));
    expect(screen.getByTestId('count').textContent).toBe('1');
  });

  // ESTE TEST FALLA con CounterBuggy: protege la regla "nunca < 0".
  it('NUNCA baja de 0 (regla de negocio)', async () => {
    render(<Counter />);
    await userEvent.click(screen.getByText('-'));
    expect(screen.getByTestId('count').textContent).toBe('0');
  });
});
