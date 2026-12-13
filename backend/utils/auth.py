import bcrypt


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode("ascii")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    # Legacy Passlib bcrypt hashes used only the first 72 bytes. New accounts
    # reject overlong input during registration instead of silently truncating.
    try:
        return bcrypt.checkpw(plain_password.encode()[:72], hashed_password.encode("ascii"))
    except (ValueError, UnicodeError):
        return False
