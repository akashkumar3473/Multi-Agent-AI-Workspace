class BlockedResponse(Exception):
    """A provider explicitly filtered this request. Do not send it elsewhere."""


class IncompleteResponse(Exception):
    """Partial output cannot satisfy an agent dependency."""
