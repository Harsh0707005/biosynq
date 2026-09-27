/**
 * Phone fields sit behind a fixed "+91", so what goes in the box has to end up as ten digits
 * however it arrived. Getting this wrong sends an OTP to a number that does not exist, and the
 * person cannot tell why.
 */
import { isValidIndianMobile, toTenDigitMobile } from '@/lib/phone/indianMobile';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};
const eq = (input: string, expected: string) =>
    t(`"${input}" → ${expected || '(empty)'}`, toTenDigitMobile(input) === expected, toTenDigitMobile(input));

// Typed by hand, the ordinary case.
eq('9876543210', '9876543210');
eq('', '');
eq('98765', '98765');

// What Chrome autofills, which used to come out as 9198765432.
eq('+919876543210', '9876543210');
eq('+91 98765 43210', '9876543210');
eq('91 98765 43210', '9876543210');
eq('919876543210', '9876543210');
eq('+91-98765-43210', '9876543210');
eq('(+91) 98765 43210', '9876543210');

// Trunk and international prefixes people paste from contacts.
eq('09876543210', '9876543210');
eq('0919876543210', '9876543210');
eq('00919876543210', '9876543210');

// Over-typing is capped at ten rather than having its start silently dropped.
eq('98765432109', '9876543210');
eq('987654321099', '9876543210');

// A number starting 91 is still a real number and must survive untouched.
eq('9198765432', '9198765432');
t('a 10-digit number starting 91 is left alone', toTenDigitMobile('9198765432').length === 10);

// Validity: Indian mobiles start 6-9.
t('a normal mobile is valid', isValidIndianMobile('9876543210'));
t('an autofilled mobile is valid', isValidIndianMobile('+91 98765 43210'));
t('a landline-style number is refused', !isValidIndianMobile('1234567890'));
t('nine digits are refused', !isValidIndianMobile('987654321'));
t('empty is refused', !isValidIndianMobile(''));

console.log(fail === 0 ? '\nALL INDIAN MOBILE TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
