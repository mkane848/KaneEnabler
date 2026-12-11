import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from './Field';

describe('Field', () => {
  it('labels the control it renders', () => {
    render(<Field label="Email">{(p) => <input className="mtg-input" {...p} />}</Field>);
    const input = screen.getByLabelText('Email');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('describes the control by its hint and error, and marks it invalid', () => {
    render(
      <Field label="Name" hint="As printed" error="Required" className="extra">
        {(p) => <input {...p} />}
      </Field>,
    );
    const input = screen.getByLabelText('Name');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby') ?? '';
    expect(describedBy.split(' ')).toHaveLength(2);
    expect(input).toHaveAccessibleDescription('As printed Required');
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
    expect(input.parentElement).toHaveClass('mtg-field', 'extra');
  });

  it('describes by the hint alone when there is no error', () => {
    render(
      <Field label="Cards" hint="One per line">
        {(p) => <textarea {...p} />}
      </Field>,
    );
    expect(screen.getByLabelText('Cards')).toHaveAccessibleDescription('One per line');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
