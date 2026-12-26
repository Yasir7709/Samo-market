# Supabase email templates

Paste each file in Supabase → Authentication → Emails → Templates → the matching template → "Message body" (Source). Subject lines (Supabase has one subject per template, so both languages are in it):

| Template in Supabase | File | Subject |
|---|---|---|
| Confirm sign up | confirm-signup.html | رمز سوق القرية · Your Village Marketplace code |
| Reset password | reset-password.html | رمز اختيار كلمة مرور جديدة · Your code to choose a new password |
| Change email address | change-email.html | تأكيد بريدك الجديد · Confirm your new email |
| Magic link | magic-link.html | رمز الدخول إلى سوق القرية · Your Village Marketplace login code |
| Invite user | invite-user.html | دعوة إلى سوق القرية · You are invited to Village Marketplace |
| Reauthentication | reauthentication.html | رمز التأكيد · Your confirmation code |
| Security → Password changed | password-changed.html | تم تغيير كلمة مرور سوق القرية · Your Village Marketplace password was changed |
| Security → Email address changed | email-changed.html | تم تغيير بريد حسابك في سوق القرية · Your Village Marketplace email was changed |

The two Security notices (no code) are sent after the change. Turn each one on in Supabase → Authentication → Emails → Security, then paste the file and the subject. They always show both languages.
