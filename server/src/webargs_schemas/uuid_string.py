from webargs import fields


class UUIDString(fields.UUID):
    """
    An id that has to be a UUID, handed to the resource as a string.

    A plain string field would let any text reach a UUID column, and the database answers that with an error
    (a 500 for the caller). The value stays a string, because the resources compare ids as strings.
    """

    def _deserialize(self, value, attr, data, **kwargs):
        return str(super()._deserialize(value, attr, data, **kwargs))
