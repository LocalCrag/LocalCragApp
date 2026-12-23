from flask import current_app


def get_bucket_placeholders():
    bucket_placeholder = "{{BUCKET_PLACEHOLDER}}"
    if current_app.config["S3_ACCESS_ENDPOINT"] and current_app.config["S3_BUCKET"]:
        if current_app.config["S3_ADDRESSING"] == "path":
            bucket_placeholder_target = (
                current_app.config["S3_ACCESS_ENDPOINT"].rstrip("/") + f"/{current_app.config['S3_BUCKET']}"
            )
        else:  # S3_ADDRESSING = 'virtual'
            bucket_placeholder_target = current_app.config["S3_ACCESS_ENDPOINT"].replace(
                "://", "://{}.".format(current_app.config["S3_BUCKET"])
            )
    else:
        bucket_placeholder_target = "{{BUCKET_PLACEHOLDER}}"  # Path only used in tests
    return bucket_placeholder, bucket_placeholder_target


def replace_live_bucket_urls_with_placeholder(text):
    bucket_placeholder, bucket_placeholder_target = get_bucket_placeholders()
    if text:
        return text.replace(bucket_placeholder_target, bucket_placeholder)
    return text


def replace_bucket_placeholders(text):
    bucket_placeholder, bucket_placeholder_target = get_bucket_placeholders()
    if text:
        return text.replace(bucket_placeholder, bucket_placeholder_target)
    else:
        return text


def storage_base_url():
    """Base URL that `File.filename_with_host` puts in front of an object key, or None without storage."""
    if not current_app.config["S3_ENDPOINT"] and not current_app.config["S3_ACCESS_ENDPOINT"]:
        return None
    endpoint = current_app.config["S3_ACCESS_ENDPOINT"] or current_app.config["S3_ENDPOINT"]
    protocol, host = endpoint.split("://", 1)
    if current_app.config["S3_ADDRESSING"] == "path":
        return "{}://{}/{}".format(protocol, host, current_app.config["S3_BUCKET"])
    # S3_ADDRESSING = 'virtual'
    return "{}://{}.{}".format(protocol, current_app.config["S3_BUCKET"], host)


def storage_url_prefixes():
    """URL prefixes of files in the app's own storage, each ending in a slash."""
    bucket_placeholder, bucket_placeholder_target = get_bucket_placeholders()
    prefixes = {bucket_placeholder + "/", bucket_placeholder_target.rstrip("/") + "/"}
    base_url = storage_base_url()
    if base_url:
        prefixes.add(base_url + "/")
    return tuple(sorted(prefixes))
