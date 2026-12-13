"""Kpal sign-in. The UI signs in with Keycloak (public client `kpulse`, PKCE) and sends the access token;
we check it against the realm's keys. Roles come from the `roles` claim provision.py adds per client."""
from functools import lru_cache

import httpx
from authlib.jose import JsonWebKey, jwt
from authlib.jose.errors import JoseError
from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel

from kpulse.config import settings


class User(BaseModel):
    username: str
    name: str
    email: str
    roles: list[str]
    is_admin: bool


@lru_cache(maxsize=1)
def jwks():
    # ponytail: keys cached for the process lifetime; restart after a Keycloak key rotation
    base = (settings.oidc_internal_url or settings.oidc_issuer).rstrip("/")
    return JsonWebKey.import_key_set(httpx.get(f"{base}/protocol/openid-connect/certs", timeout=10).json())


def current_user(authorization: str = Header(default="")) -> User:
    if settings.env == "dev" and settings.dev_user:  # laptop only: no Keycloak needed
        return User(username=settings.dev_user, name=settings.dev_user, email="", roles=["member"], is_admin=False)  # demo: a guest is never an admin
    scheme, _, tok = authorization.partition(" ")
    if scheme.lower() != "bearer" or not tok:
        raise HTTPException(401, "sign in")
    try:
        claims = jwt.decode(tok, jwks(), claims_options={
            "iss": {"essential": True, "value": settings.oidc_issuer.rstrip("/")},
            "azp": {"essential": True, "value": settings.oidc_client_id}})
        claims.validate()
    except (JoseError, ValueError) as e:
        raise HTTPException(401, "sign in again") from e
    roles = list(claims.get("roles") or claims.get("resource_access", {}).get(settings.oidc_client_id, {}).get("roles", []))
    if not {"admin", "member"} & set(roles):  # the realm can hold accounts that aren't staff (roles.py)
        raise HTTPException(403, "KPulse is for Kpal staff")
    return User(username=claims["preferred_username"], name=claims.get("name", ""), email=claims.get("email", ""),
                roles=roles, is_admin="admin" in roles)


def require_admin(user: User = Depends(current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(403, "admins only (SRE)")
    return user
