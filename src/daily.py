"""Check official sources each day, including when the desk is closed."""

import collection
import editions

if __name__ == "__main__":
    editions.prepare()
    collection.init()
    collection.update_official(automatic=True)
