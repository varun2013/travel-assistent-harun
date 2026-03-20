Issue: One of our main issues is authentication/session inconsistency: the user appears logged in, but some API requests return unauthorized.

After logging in, the user appears authenticated in the UI.

However, when making API requests (for example fetching trips or adding to plan), the backend sometimes returns "unauthorized" or behaves as if the user is not logged in.

We suspect this may be related to:
- Supabase session handling
- Token not being properly passed to API routes
- Inconsistency between client and server in App Router


The goal of this test task is to:
- Identify the root cause
- Fix the authentication/session inconsistency
- Ensure authenticated API requests work reliably

Bug report:- 
Requests that go through the client helper authedFetch() fail with 401 unauthorized (backend returns { ok:false, error:"missing_auth" } or { error:"no_user" } depending on the route)

Cause: 
ib/api/authedFetch.ts was building the Authorization: Bearer <token> header by reading access_token from localStorage.travelmind_session.
But lib/authStorage.ts / lib/supabaseAuth.ts (email login) only saved a localStorage object like:
{ loggedIn, userId, email }
No access_token field
Result: authedFetch() often ended up with no token → backend treated the request as unauthenticated.


fix: 
Updated lib/api/authedFetch.ts so it gets the access token from the current Supabase auth session (supabase.auth.getSession()), instead of relying on a custom localStorage shape.


Test User
Test user:
Email: test@pathory.dev
Password: Pathory123

Tired to login with the creds that client has provided but got "Invalid login credentials issue"

Sign up using a new email and credentails and got his issues. 

Issues:- w



Hi harun 

I've able to reproduce the issue with authentication/session incosistency, specifcally it happened when clicking on a trip from the "My Travels" list. The site shows the user is not authencated ever though user is logged in, but in certain actions like opeaning a trip behave as if the user isn't authenticated. 

Here is the break down of the issue:- 
1. Root Cause
When the user logs in, user's auth session is stored in local storage object "travelmind_session" that only contains fields such as 
    - loggedIn
    - userId
    - email

However, the access token is not stored in the "travelmind_session" even though its correctly managed by supabase and available under its own storage key "sb-vqrkvmitcqtddlshdiwg-auth-token"

I've attached the snapshot for your reference

In the authedFetch.ts was building the Authorization: Bearer <token> header by reading access_token from localStorage.travelmind_session that has no token. 

the method getAccessToken() was extracting the token from local storage key "travelmind_session"  has not token and was returning undefined

Result: authedFetch() often ended up with no token -> backend treated the request as unauthenticated.

Fix: 
I've updated the getAccessToken() method to directly get token from supabase session instead of reading from localStorage 
ex: supabase.auth.getSession()

now the API requests retrive the token directly, this ensures 
    - The latest valid access_token is always used
    - Token refresh/rotation is handled correctly by Supabase
    - No dependency on custom localStorage structure


This issue is now fixed and its working with apis. 

Apart from this I've encountered some more issues while testing the flow of the website. Here are list of some of the issues that I've identified. 

Issues:- 

1. Getting Error while creating a New Travel Plan
Description: 


Steps to reproduce:

Video Link: https://vimeo.com/1175402348/7702201ff3