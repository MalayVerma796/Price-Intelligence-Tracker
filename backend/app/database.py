import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

load_dotenv()  # reads the .env file

DATABASE_URL = os.getenv("DATABASE_URL")

engine = create_engine(DATABASE_URL)       # the connection to the database
SessionLocal = sessionmaker(bind=engine)   # creates "sessions" (conversations with the DB)
Base = declarative_base()                  # parent class for all our table classes
