import os
from datetime import datetime, timezone
from uuid import uuid4

from flask import Response, abort, current_app, send_from_directory, stream_with_context


ALLOWED_OD_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "pdf", "webp", "doc", "docx"}
ALLOWED_OD_MIMETYPES = {
    "image/png",
    "image/jpeg",
    "image/gif",
    "application/pdf",
    "image/webp",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
}
IMAGE_SIGNATURES = {
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"GIF87a": "image/gif",
    b"GIF89a": "image/gif",
}


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def configure_uploads(app):
    project_root = os.path.abspath(os.path.join(app.root_path, os.pardir))
    upload_root = app.config.get("LOCAL_UPLOAD_ROOT") or os.path.join(project_root, "uploads")
    os.makedirs(upload_root, exist_ok=True)

    if app.config["STORAGE_BACKEND"] == "local":
        upload_folder = os.path.join(upload_root, app.config["OD_UPLOAD_PREFIX"])
        leave_upload_folder = os.path.join(upload_root, app.config["LEAVE_UPLOAD_PREFIX"])
        os.makedirs(upload_folder, exist_ok=True)
        os.makedirs(leave_upload_folder, exist_ok=True)
        app.config["OD_UPLOAD_FOLDER"] = upload_folder
        app.config["LEAVE_UPLOAD_FOLDER"] = leave_upload_folder


def storage_key(prefix, filename):
    base_prefix = current_app.config.get("STORAGE_PREFIX", "").strip("/")
    parts = [part for part in (base_prefix, prefix.strip("/"), filename) if part]
    return "/".join(parts)


def storage_backend():
    return current_app.config.get("STORAGE_BACKEND", "local")


def object_storage_enabled():
    return storage_backend() in {"s3", "oci", "supabase"}


def build_object_storage_client_kwargs():
    client_kwargs = {
        "service_name": "s3",
        "region_name": current_app.config.get("STORAGE_REGION"),
    }

    endpoint_url = current_app.config.get("STORAGE_ENDPOINT_URL")
    if endpoint_url:
        client_kwargs["endpoint_url"] = endpoint_url

    access_key_id = current_app.config.get("STORAGE_ACCESS_KEY_ID")
    secret_access_key = current_app.config.get("STORAGE_SECRET_ACCESS_KEY")
    if access_key_id and secret_access_key:
        client_kwargs["aws_access_key_id"] = access_key_id
        client_kwargs["aws_secret_access_key"] = secret_access_key

    try:
        from botocore.config import Config as BotoConfig
    except ImportError:
        BotoConfig = None

    if BotoConfig is not None:
        client_kwargs["config"] = BotoConfig(
            signature_version="s3v4",
            s3={"addressing_style": current_app.config.get("STORAGE_ADDRESSING_STYLE", "auto")},
        )
    return client_kwargs


def object_storage_client():
    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError("boto3 must be installed when using object storage backends.") from exc

    return boto3.client(**build_object_storage_client_kwargs())


def allowed_od_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_OD_EXTENSIONS


def sniff_upload_mimetype(file_storage):
    header = file_storage.stream.read(16)
    file_storage.stream.seek(0)

    if header.startswith(b"%PDF"):
        return "application/pdf"
    if header.startswith(b"RIFF") and b"WEBP" in header:
        return "image/webp"
    if header.startswith(b"PK\x03\x04"):
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    if header.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return "application/msword"

    for signature, mimetype in IMAGE_SIGNATURES.items():
        if header.startswith(signature):
            return mimetype

    return None


def validate_uploaded_proof(file_storage):
    if not file_storage or not file_storage.filename:
        return None, None, "Proof file is missing."

    if not allowed_od_file(file_storage.filename):
        return None, None, "Only PNG, JPG, GIF, PDF, WEBP, DOC, and DOCX files are allowed."

    detected_mimetype = sniff_upload_mimetype(file_storage)
    if detected_mimetype not in ALLOWED_OD_MIMETYPES:
        return None, None, "Uploaded proof does not match an allowed file type."

    extension = file_storage.filename.rsplit(".", 1)[1].lower()
    expected_extensions = {
        "image/png": {"png"},
        "image/jpeg": {"jpg", "jpeg"},
        "image/gif": {"gif"},
        "application/pdf": {"pdf"},
        "image/webp": {"webp"},
        "application/msword": {"doc"},
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {"docx"}
    }
    allowed_exts = expected_extensions.get(detected_mimetype, set())
    if extension not in allowed_exts:
        return None, None, "File extension does not match file content."

    safe_filename = f"{utcnow().strftime('%Y%m%d%H%M%S')}_{uuid4().hex}.{extension}"
    return safe_filename, detected_mimetype, None


def validate_uploaded_document(file_storage):
    return validate_uploaded_proof(file_storage)


def save_uploaded_file(file_storage, prefix, filename, mimetype):
    if object_storage_enabled():
        client = object_storage_client()
        key = storage_key(prefix, filename)
        file_storage.stream.seek(0)
        client.upload_fileobj(
            file_storage.stream,
            current_app.config["STORAGE_BUCKET"],
            key,
            ExtraArgs={"ContentType": mimetype},
        )
        return

    folder_config_key = "OD_UPLOAD_FOLDER" if prefix == current_app.config["OD_UPLOAD_PREFIX"] else "LEAVE_UPLOAD_FOLDER"
    file_storage.stream.seek(0)
    file_storage.save(os.path.join(current_app.config[folder_config_key], filename))


def uploaded_file_exists(prefix, filename):
    if object_storage_enabled():
        client = object_storage_client()
        try:
            client.head_object(Bucket=current_app.config["STORAGE_BUCKET"], Key=storage_key(prefix, filename))
            return True
        except Exception:
            return False

    folder_config_key = "OD_UPLOAD_FOLDER" if prefix == current_app.config["OD_UPLOAD_PREFIX"] else "LEAVE_UPLOAD_FOLDER"
    return os.path.exists(os.path.join(current_app.config[folder_config_key], filename))


def _iter_storage_body(body, chunk_size=65536):
    """Yield chunks from an object-storage stream without full-file buffering."""
    try:
        if hasattr(body, "iter_chunks"):
            for chunk in body.iter_chunks(chunk_size=chunk_size):
                if chunk:
                    yield chunk
        else:
            while True:
                chunk = body.read(chunk_size)
                if not chunk:
                    break
                yield chunk
    finally:
        close_fn = getattr(body, "close", None)
        if callable(close_fn):
            close_fn()


def build_file_response(prefix, filename, mimetype):
    """Stream proof files from private object storage or local disk through Flask authorization."""
    safe_name = os.path.basename(filename or "proof").replace('"', "").replace("\r", "").replace("\n", "")
    inline_mimetypes = {"image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"}

    if object_storage_enabled():
        client = object_storage_client()
        try:
            obj = client.get_object(Bucket=current_app.config["STORAGE_BUCKET"], Key=storage_key(prefix, filename))
        except Exception as exc:
            err_code = str(getattr(exc, "response", {}).get("Error", {}).get("Code", ""))
            if err_code in {"NoSuchKey", "404", "NotFound"}:
                abort(404)
            raise

        resolved_mimetype = mimetype or obj.get("ContentType") or "application/octet-stream"
        disposition = "inline" if resolved_mimetype in inline_mimetypes else "attachment"
        headers = {
            "Content-Disposition": f'{disposition}; filename="{safe_name}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        }
        content_length = obj.get("ContentLength")
        if isinstance(content_length, int) and content_length >= 0:
            headers["Content-Length"] = str(content_length)

        body = obj["Body"]
        return Response(
            stream_with_context(_iter_storage_body(body)),
            status=200,
            mimetype=resolved_mimetype,
            headers=headers,
        )

    folder_config_key = "OD_UPLOAD_FOLDER" if prefix == current_app.config["OD_UPLOAD_PREFIX"] else "LEAVE_UPLOAD_FOLDER"
    response = send_from_directory(
        current_app.config[folder_config_key],
        filename,
        as_attachment=(mimetype not in inline_mimetypes if mimetype else False),
        mimetype=mimetype,
    )
    response.headers.setdefault("Cache-Control", "private, no-store")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


def delete_uploaded_file(prefix, filename):
    if not filename:
        return

    if object_storage_enabled():
        client = object_storage_client()
        client.delete_object(Bucket=current_app.config["STORAGE_BUCKET"], Key=storage_key(prefix, filename))
        return

    folder_config_key = "OD_UPLOAD_FOLDER" if prefix == current_app.config["OD_UPLOAD_PREFIX"] else "LEAVE_UPLOAD_FOLDER"
    file_path = os.path.join(current_app.config[folder_config_key], filename)
    if os.path.exists(file_path):
        os.remove(file_path)
