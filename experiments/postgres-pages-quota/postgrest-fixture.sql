-- Disposable adapter roles only. Never apply to a real project.
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'pages-quota-lab-only';
CREATE ROLE pages_lab_anon NOLOGIN;
CREATE ROLE pages_lab_limiter NOLOGIN;
GRANT pages_lab_anon, pages_lab_limiter TO authenticator;

GRANT USAGE ON SCHEMA pages_quota_lab TO pages_lab_anon, pages_lab_limiter;
GRANT EXECUTE ON FUNCTION pages_quota_lab.consume(text, text, integer, integer)
  TO pages_lab_limiter;
