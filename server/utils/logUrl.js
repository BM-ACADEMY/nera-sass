/**
 * The URL written to the request log, with secrets taken out:
 * - one-time tokens in invitation, invite and reset-password paths
 * - webhook verify tokens in the query string (Meta sends hub.verify_token on
 *   the subscribe check; some proxies rewrite the dots to underscores)
 */
const PATH_TOKENS = /(\/api\/auth\/invitations\/|\/invite\/|\/reset-password\/)(?!accept(?:[/?#]|$))[^/?#]+/g;
const QUERY_SECRETS = /([?&](?:hub[._]verify_token|verify_token|access_token)=)[^&#]*/gi;

function logUrl(url) {
  return String(url || '')
    .replace(PATH_TOKENS, '$1[token]')
    .replace(QUERY_SECRETS, '$1[hidden]');
}

module.exports = { logUrl };
