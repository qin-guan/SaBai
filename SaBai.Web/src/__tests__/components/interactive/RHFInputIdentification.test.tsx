import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormProvider, useForm } from 'react-hook-form';
import { RHFInput } from '@/components/interactive/RHF/RHFInput';

function Form() {
  const methods = useForm({ defaultValues: { identificationNumber: '', contactNo: '' } });
  return <FormProvider {...methods}><RHFInput name="identificationNumber" label="Identification number" type="text" digitsOnly placeholder="eg. 100123456" /><RHFInput name="contactNo" label="Phone number" type="text" digitsOnly placeholder="eg 088234567" /></FormProvider>;
}

it.each(['Identification number', 'Phone number'])('accepts only digits in %s, warns, and preserves zeros', async (label) => {
  const user = userEvent.setup();
  render(<Form />);
  const input = screen.getByLabelText(label);
  expect(input).toHaveAttribute('placeholder', label === 'Phone number' ? 'eg 088234567' : 'eg. 100123456');
  expect(input).toHaveAttribute('inputmode', 'numeric');
  await user.type(input, 'NIL');
  expect(input).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('Use numbers only');
  await user.type(input, '001234');
  expect(input).toHaveValue('001234');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  await user.paste('A-5');
  expect(input).toHaveValue('0012345');
  expect(screen.getByRole('status')).toHaveTextContent('Use numbers only');
  if (label === 'Phone number') {
    await user.clear(input);
    await user.paste('088 234 567');
    expect(input).toHaveValue('088234567');
  }
});
