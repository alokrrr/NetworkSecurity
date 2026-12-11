import sys
from pathlib import Path

try:
    from networksecurity.logging import logger
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from networksecurity.logging import logger

class NetworkSecurityException(Exception):
    def __init__(self,error_message,error_details:sys):
        self.error_message = error_message
        exc_info = error_details.exc_info()
        exc_tb = exc_info[2]
        if exc_tb is not None:
            self.lineno=exc_tb.tb_lineno
            self.file_name=exc_tb.tb_frame.f_code.co_filename
        else:
            self.lineno=0
            self.file_name="unknown"
    
    def __str__(self):
        return "Error occured in python script name [{0}] line number [{1}] error message [{2}]".format(
        self.file_name, self.lineno, str(self.error_message))
        
if __name__=='__main__':
    try:
        logger.logging.info("Enter the try block")
        a=1/0
        print("This will not be printed",a)
    except Exception as e:
           raise NetworkSecurityException(e,sys)
           