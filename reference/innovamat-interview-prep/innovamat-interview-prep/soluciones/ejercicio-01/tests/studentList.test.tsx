import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StudentList } from '../src/StudentList';

describe('StudentList', () => {
  it('muestra todos los alumnos inicialmente', () => {
    render(<StudentList />);
    expect(screen.getByText(/Martina/)).toBeInTheDocument();
    expect(screen.getByText(/Bruna/)).toBeInTheDocument();
  });

  it('filtra por nombre (case insensitive)', async () => {
    render(<StudentList />);
    await userEvent.type(screen.getByLabelText('Buscar alumno'), 'MAR');
    expect(screen.getByText(/Martina/)).toBeInTheDocument();
    expect(screen.queryByText(/Bruna/)).not.toBeInTheDocument();
  });

  it('muestra mensaje cuando no hay resultados', async () => {
    render(<StudentList />);
    await userEvent.type(screen.getByLabelText('Buscar alumno'), 'zzz');
    expect(screen.getByText('Sin resultados')).toBeInTheDocument();
  });
});
