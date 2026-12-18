// Vercel Routing Middleware (proxy.js) - Basic Auth protection for internal pages
function unauthorizedResponse() {
  return new Response('Authentication required.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Bahan Ajar Bu Guru - Internal"',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store'
    }
  });
}

module.exports = function proxy(request) {
  const adminUser = process.env.ADMIN_USER;
  const adminPass = process.env.ADMIN_PASS;

  if (!adminUser || !adminPass) {
    return unauthorizedResponse();
  }

  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Basic ')) {
    return unauthorizedResponse();
  }

  try {
    const decoded = atob(authHeader.slice(6).trim());
    const sepIndex = decoded.indexOf(':');
    if (sepIndex === -1) return unauthorizedResponse();

    const user = decoded.slice(0, sepIndex);
    const pass = decoded.slice(sepIndex + 1);
    if (user !== adminUser || pass !== adminPass) {
      return unauthorizedResponse();
    }
  } catch (e) {
    return unauthorizedResponse();
  }

  return new Response(null, {
    headers: {
      'x-middleware-next': '1',
      'X-Robots-Tag': 'noindex, nofollow'
    }
  });
};
