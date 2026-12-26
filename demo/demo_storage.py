from django.core.files.storage import FileSystemStorage


class LocalStorage(FileSystemStorage):
    def url(self, name, parameters=None, **kwargs):
        # Material.source_url passes S3 response headers; a plain file has none.
        return super().url(name)
