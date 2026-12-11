from pymongo import MongoClient
uri = "mongodb+srv://galokaryan28_db_user:<password>@cluster0.oyfngv5.mongodb.net/"
client = MongoClient(uri)
try:
    client.admin.command("ping")
    print("Connected successfully")
    client.close()

except Exception as e:
    raise Exception(
        "The following error occurred: ", e)